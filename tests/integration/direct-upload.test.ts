// Doğrudan yükleme (lib/storage/direct-upload.ts): yükleme adresi yalnızca kurallara uyan isteğe verilir;
// geçici dosya yalnızca aynı kişi, aynı form ve aynı alan için, bir kez ve süresi içinde kullanılır; her durumda
// silinir. Süresi dolan ve sahipsiz geçici dosyaları zamanlanmış iş siler. S3 taklit edilir.

import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { cleanupUsers, createUser, db, describeDb } from "./helpers";

const store = vi.hoisted(() => new Map<string, { bytes: Uint8Array; lastModified: Date }>());
const deleted = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/storage/s3", () => ({
  bucketName: (b: string) => (b === "PRIVATE" ? "gamejam-private" : "gamejam-public"),
  presignedPutUrl: vi.fn(async (_b: string, key: string) => `http://localhost:9000/gamejam-private/${key}?X-Amz-Signature=x`),
  headObjectSize: vi.fn(async (_b: string, key: string) => store.get(key)?.bytes.length ?? null),
  getObject: vi.fn(async (_b: string, key: string) => store.get(key)?.bytes ?? null),
  deleteObject: vi.fn(async (_b: string, key: string) => {
    deleted.push(key);
    store.delete(key);
  }),
  listObjects: vi.fn(async (_b: string, prefix: string) =>
    [...store.entries()].filter(([k]) => k.startsWith(prefix)).map(([key, v]) => ({ key, lastModified: v.lastModified })),
  ),
}));

const PDF = new TextEncoder().encode("%PDF-1.7\n% test\n");
const users: string[] = [];

async function newUser() {
  const u = await createUser();
  users.push(u.id);
  return u;
}

beforeEach(() => {
  store.clear();
  deleted.length = 0;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
});

afterAll(async () => {
  const prisma = await db();
  await prisma.rateLimitHit.deleteMany({ where: { key: { startsWith: "upload:prepare:" } } });
  await cleanupUsers(users);
});

const target = { islem: "basvuru" as const, args: ["etkinlik-1"] };
const request = { field: "transcript", name: "transkript.pdf", size: PDF.length, type: "application/pdf" };

describeDb("doğrudan yükleme", () => {
  it("adres verir, geçici kayıt açar; form bu kayıtla dosyayı alır, kayıt tek kullanımlıktır", async () => {
    const { prepareDirectUpload, materializeDirectUploads } = await import("@/lib/storage/direct-upload");
    const prisma = await db();
    const u = await newUser();

    const prepared = await prepareDirectUpload(u.id, target, request);
    expect(prepared.url).toContain("X-Amz-Signature");
    expect(prepared.headers).toEqual({ "Content-Type": "application/pdf" });
    const row = await prisma.pendingUpload.findUniqueOrThrow({ where: { id: prepared.id } });
    expect(row.storageKey.startsWith("tmp/")).toBe(true);

    store.set(row.storageKey, { bytes: PDF, lastModified: new Date() });
    const form = new FormData();
    form.append("__yukleme:transcript", prepared.id);
    const { cleanup } = await materializeDirectUploads(form, u.id, target);
    const file = form.get("transcript");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("transkript.pdf");
    expect(new Uint8Array(await (file as File).arrayBuffer())).toEqual(PDF);
    expect(form.has("__yukleme:transcript")).toBe(false);
    expect(await prisma.pendingUpload.count({ where: { id: prepared.id } })).toBe(0);

    await cleanup();
    expect(deleted).toContain(row.storageKey);

    // Aynı kimlik ikinci kez kullanılamaz.
    const again = new FormData();
    again.append("__yukleme:transcript", prepared.id);
    await expect(materializeDirectUploads(again, u.id, target)).rejects.toThrow(/bulunamadı/);
  });

  it("başka kişi, başka form ya da başka alan için kullanılamaz", async () => {
    const { prepareDirectUpload, materializeDirectUploads } = await import("@/lib/storage/direct-upload");
    const owner = await newUser();
    const other = await newUser();
    const prepared = await prepareDirectUpload(owner.id, target, request);

    const use = (userId: string, t: typeof target, field = "transcript") => {
      const form = new FormData();
      form.append(`__yukleme:${field}`, prepared.id);
      return materializeDirectUploads(form, userId, t);
    };
    await expect(use(other.id, target)).rejects.toThrow(/bulunamadı/);
    await expect(use(owner.id, { islem: "basvuru", args: ["baska-etkinlik"] })).rejects.toThrow(/bulunamadı/);
    await expect(use(owner.id, target, "logo")).rejects.toThrow(/bulunamadı/);
  });

  it("depoya ulaşmayan ya da sınırı aşan dosya kullanılmaz ve silinir", async () => {
    const { prepareDirectUpload, materializeDirectUploads } = await import("@/lib/storage/direct-upload");
    const prisma = await db();
    const u = await newUser();

    const missing = await prepareDirectUpload(u.id, target, request);
    const f1 = new FormData();
    f1.append("__yukleme:transcript", missing.id);
    await expect(materializeDirectUploads(f1, u.id, target)).rejects.toThrow(/ulaşmadı/);

    // Beyan küçük ama depoya büyük dosya yüklenmiş: gerçek boyut sunucuda denetlenir.
    const big = await prepareDirectUpload(u.id, target, request);
    const key = (await prisma.pendingUpload.findUniqueOrThrow({ where: { id: big.id } })).storageKey;
    store.set(key, { bytes: new Uint8Array(10 * 1024 * 1024 + 1), lastModified: new Date() });
    const f2 = new FormData();
    f2.append("__yukleme:transcript", big.id);
    await expect(materializeDirectUploads(f2, u.id, target)).rejects.toThrow(/10 MB/);
    expect(deleted).toContain(key);
    expect(store.has(key)).toBe(false);
  });

  it("süresi dolmuş yükleme kullanılmaz", async () => {
    const { prepareDirectUpload, materializeDirectUploads } = await import("@/lib/storage/direct-upload");
    const prisma = await db();
    const u = await newUser();
    const prepared = await prepareDirectUpload(u.id, target, request);
    await prisma.pendingUpload.update({ where: { id: prepared.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const row = await prisma.pendingUpload.findUniqueOrThrow({ where: { id: prepared.id } });
    store.set(row.storageKey, { bytes: PDF, lastModified: new Date() });
    const form = new FormData();
    form.append("__yukleme:transcript", prepared.id);
    await expect(materializeDirectUploads(form, u.id, target)).rejects.toThrow(/süresi doldu/);
    expect(deleted).toContain(row.storageKey);
  });

  it("alan, boyut ve kota adres verilmeden denetlenir", async () => {
    const { prepareDirectUpload } = await import("@/lib/storage/direct-upload");
    const { USER_STORAGE_QUOTA_BYTES } = await import("@/lib/storage/files");
    const prisma = await db();
    const u = await newUser();
    await expect(prepareDirectUpload(u.id, target, { ...request, field: "zip" })).rejects.toThrow(/alanı yok/);
    await expect(prepareDirectUpload(u.id, target, { ...request, size: 11 * 1024 * 1024 })).rejects.toThrow(/10 MB/);

    await prisma.fileObject.create({
      data: {
        bucket: "PRIVATE",
        storageKey: `test/${u.id}`,
        originalName: "eski.pdf",
        mimeType: "application/pdf",
        sizeBytes: USER_STORAGE_QUOTA_BYTES - 10,
        sha256: "x",
        uploadedById: u.id,
      },
    });
    await expect(prepareDirectUpload(u.id, target, request)).rejects.toThrow(/kota/i);
    expect(await prisma.pendingUpload.count({ where: { userId: u.id } })).toBe(0);
    await prisma.fileObject.deleteMany({ where: { uploadedById: u.id } });
  });

  it("zamanlanmış iş süresi dolan ve sahipsiz geçici dosyaları siler, yenilere dokunmaz", async () => {
    const { prepareDirectUpload, sweepPendingUploads } = await import("@/lib/storage/direct-upload");
    const prisma = await db();
    const u = await newUser();
    const expired = await prepareDirectUpload(u.id, target, request);
    const fresh = await prepareDirectUpload(u.id, target, request);
    await prisma.pendingUpload.update({ where: { id: expired.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expiredKey = (await prisma.pendingUpload.findUniqueOrThrow({ where: { id: expired.id } })).storageKey;
    const freshKey = (await prisma.pendingUpload.findUniqueOrThrow({ where: { id: fresh.id } })).storageKey;
    const old = new Date(Date.now() - 7 * 60 * 60 * 1000);
    store.set(expiredKey, { bytes: PDF, lastModified: new Date() });
    store.set(freshKey, { bytes: PDF, lastModified: old });
    store.set("tmp/2026/sahipsiz", { bytes: PDF, lastModified: old });
    store.set("tmp/2026/yeni-sahipsiz", { bytes: PDF, lastModified: new Date() });

    const result = await sweepPendingUploads();
    expect(result.expired).toBeGreaterThanOrEqual(1);
    expect(result.orphans).toBe(1);
    expect(store.has(expiredKey)).toBe(false);
    expect(store.has("tmp/2026/sahipsiz")).toBe(false);
    expect(store.has(freshKey)).toBe(true);
    expect(store.has("tmp/2026/yeni-sahipsiz")).toBe(true);
    expect(await prisma.pendingUpload.count({ where: { id: expired.id } })).toBe(0);
    expect(await prisma.pendingUpload.count({ where: { id: fresh.id } })).toBe(1);
  });

  it("Supabase ayarlıysa imzalı yükleme adresi Supabase'ten alınır", async () => {
    process.env.SUPABASE_URL = "https://proje.supabase.co";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ url: "/object/upload/sign/gamejam-private/tmp/x?token=abc" }), { status: 200 }),
    );
    const { prepareDirectUpload } = await import("@/lib/storage/direct-upload");
    const u = await newUser();
    const prepared = await prepareDirectUpload(u.id, target, request);
    expect(prepared.url).toBe("https://proje.supabase.co/storage/v1/object/upload/sign/gamejam-private/tmp/x?token=abc");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/proje\.supabase\.co\/storage\/v1\/object\/upload\/sign\/gamejam-private\/tmp\//);
    expect((init?.headers as Record<string, string>).apikey).toBe("sb_secret_test");
    fetchMock.mockRestore();
  });
});
