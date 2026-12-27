// Kritik kabul testleri 19–24: zararlı dosya, tema sürümü, GitHub kesintisi, iptal belge, HTML5 yalıtımı, eş zamanlı oy.

import net from "node:net";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { db, describeDb } from "../helpers";
import { application, cleanup, event, game, member, team, user } from "./fixtures";

const s3 = vi.hoisted(() => ({ putObject: vi.fn(async () => undefined), getGameObjectStream: vi.fn(async (key: string): Promise<{ body: ReadableStream; size: number | null } | null> => (key ? null : null)) }));
vi.mock("@/lib/storage/s3", async (orig) => ({ ...(await orig<typeof import("@/lib/storage/s3")>()), ...s3 }));

afterAll(cleanup);
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.CLAMAV_HOST;
  delete process.env.CLAMAV_PORT;
});

const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF";
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

/** clamd INSTREAM protokolünü konuşan küçük sahte tarayıcı: EICAR imzası görürse FOUND der. */
async function fakeClamd() {
  const server = net.createServer((socket) => {
    let buf = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length >= 4 && buf.subarray(buf.length - 4).equals(Buffer.alloc(4))) {
        socket.end(buf.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE") ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { port: (server.address() as net.AddressInfo).port, close: () => new Promise<void>((r) => server.close(() => r())) };
}

describeDb("KT-19 Zararlı/izinsiz dosya reddedilir", () => {
  it("uzantısı değiştirilmiş program, izin verilmeyen tür ve virüslü dosya depoya yazılmadan reddedilir", async () => {
    const { storeUpload } = await import("@/lib/storage/files");
    const prisma = await db();
    const u = await user();
    const upload = (bytes: string | Uint8Array<ArrayBuffer>, name: string) =>
      storeUpload({ file: new File([typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes], name), kind: "transcript", bucket: "PRIVATE", field: "dosya", uploadedById: u.id });
    s3.putObject.mockClear();

    // Windows programı (MZ imzası) "transkript.pdf" adıyla: içerik imzası tutmaz.
    await expect(upload(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]), "transkript.pdf")).rejects.toThrow();
    // Transkript alanına resim: tür izni yok.
    await expect(upload(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]), "foto.jpg")).rejects.toThrow();

    const clamd = await fakeClamd();
    process.env.CLAMAV_HOST = "127.0.0.1";
    process.env.CLAMAV_PORT = String(clamd.port);
    await expect(upload(`${PDF}\n${EICAR}`, "transkript.pdf")).rejects.toThrow(/zararlı içerik/);
    await expect(upload(PDF, "transkript.pdf")).resolves.toMatchObject({ mimeType: "application/pdf" });
    await clamd.close();

    // Tarayıcıya ulaşılamazsa dosya kabul edilmez (kapalıyken güvenli).
    await expect(upload(PDF, "transkript.pdf")).rejects.toThrow(/taraması şu an yapılamıyor/);

    expect(s3.putObject).toHaveBeenCalledTimes(1);
    expect(await prisma.fileObject.count({ where: { uploadedById: u.id } })).toBe(1);
    await prisma.fileObject.deleteMany({ where: { uploadedById: u.id } });
  });
});

describeDb("KT-20 Yeni görsel tema eskiyi etkilemez", () => {
  it("yeni sürüm ve başka etkinliğin teması, yayındaki sürümü ve geçmiş etkinliğin görünümünü değiştirmez", async () => {
    const { saveTheme, publishThemeVersion } = await import("@/modules/events/service");
    const { resolveEventTheme } = await import("@/modules/archive/rules");
    const { FONT_IDS } = await import("@/modules/events/theme");
    const prisma = await db();
    const font = FONT_IDS[0]!;
    const old = await event({ year: 2026 });
    const { actor: oldOrg } = await member(old.id, "ORGANIZER");
    await saveTheme(oldOrg, { primaryColor: "#B91C1C", secondaryColor: "#FDE68A", fontFamily: font, homeLayout: ["hero"], publish: true });
    const v1 = await prisma.eventTheme.findFirstOrThrow({ where: { eventId: old.id, version: 1 } });

    // Aynı etkinlikte yeni taslak sürüm: yayındaki sürüm değişmez.
    await saveTheme(oldOrg, { primaryColor: "#000000", secondaryColor: "#FFFFFF", fontFamily: font, homeLayout: ["hero"], publish: false });
    // Yeni etkinliğin teması.
    const fresh = await event({ year: 2027 });
    const { actor: newOrg } = await member(fresh.id, "ORGANIZER");
    await saveTheme(newOrg, { primaryColor: "#1D4ED8", secondaryColor: "#E0E7FF", fontFamily: font, homeLayout: ["hero"], publish: true });
    const other = await prisma.eventTheme.findFirstOrThrow({ where: { eventId: fresh.id } });

    const oldNow = await prisma.event.findUniqueOrThrow({ where: { id: old.id } });
    expect(oldNow.activeThemeId).toBe(v1.id);
    expect(await prisma.eventTheme.findUniqueOrThrow({ where: { id: v1.id } })).toMatchObject({ primaryColor: "#B91C1C", version: 1 });
    // Görünüm çözümü: kendi aktif sürümü; başka etkinliğin teması kimliği verilse bile kullanılmaz.
    const all = await prisma.eventTheme.findMany({ where: { eventId: { in: [old.id, fresh.id] } } });
    expect(resolveEventTheme(oldNow, all)?.id).toBe(v1.id);
    expect(resolveEventTheme({ id: old.id, activeThemeId: other.id }, all)).toBeNull();
    // Başka etkinliğin tema sürümü bu etkinlikte yayına alınamaz.
    await expect(publishThemeVersion(oldOrg, other.id)).rejects.toThrow(/Tema sürümü bulunamadı/);
  });
});

describeDb("KT-21 GitHub kesintisinde sistem çalışır", () => {
  it("GitHub'a ulaşılamazken özet 'ulaşılamıyor' olarak saklanır, puanlama ve seçim devam eder", async () => {
    const { refreshGithubProfile, loadEvaluation } = await import("@/modules/applications/evaluation");
    const { applyRankingResults } = await import("@/modules/applications/selection-service");
    const prisma = await db();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed: getaddrinfo ENOTFOUND api.github.com"); }));

    const e = await event({ settings: { programmerQuota: 1, reserveCount: 1 } });
    const { actor } = await member(e.id, "ORGANIZER");
    const username = `kt21-${Date.now().toString(36)}`;
    const a = await application(e.id, { gpa: 3.5 });
    const b = await application(e.id, { gpa: 2.5 });
    await prisma.application.update({ where: { id: a.application.id }, data: { githubUrl: `https://github.com/${username}` } });
    // Seçim, en az bir değerlendirici incelemesi olan başvuruları sıralar.
    for (const app of [a, b]) {
      await prisma.applicationReview.create({
        data: { applicationId: app.application.id, reviewerId: actor.userId, portfolio: 3, experience: 3, tech: 3, motivation: 3 },
      });
    }

    await expect(refreshGithubProfile(username, e.id)).resolves.toBeUndefined();
    expect(await prisma.githubProfile.findUniqueOrThrow({ where: { username } })).toMatchObject({ status: "unavailable", score: null });

    const { rows } = await loadEvaluation(e.id);
    const scoreA = rows.find((r) => r.application.id === a.application.id)!.score;
    expect(scoreA.githubPending).toBe(true);
    const summary = await applyRankingResults(actor, "http://test.local");
    expect(summary).toMatchObject({ accepted: 1, reserve: 1, failed: [] });
    expect((await prisma.application.findUniqueOrThrow({ where: { id: b.application.id } })).status).toBe("RESERVE");
    await prisma.githubProfile.delete({ where: { username } });
  });
});

describeDb("KT-22 İptal edilen belge geçersizdir", () => {
  it("iptal edilen belge doğrulamada geçersiz görünür; iptal geri alınamaz ve gerekçe zorunludur", async () => {
    const { revokeCertificate, findForVerification } = await import("@/modules/certificates/service");
    const prisma = await db();
    const e = await event();
    const { actor } = await member(e.id, "ORGANIZER");
    const p = await member(e.id, "PARTICIPANT");
    const number = `KT22-${Date.now().toString(36).toUpperCase()}`;
    const cert = await prisma.certificate.create({
      data: { number, key: `kt22:${e.id}:${p.user.id}`, eventId: e.id, userId: p.user.id, type: "PARTICIPANT", status: "ISSUED", issuedAt: new Date() },
    });
    expect((await findForVerification(number))?.status).toBe("ISSUED");

    await expect(revokeCertificate(actor, cert.id, "kısa")).rejects.toThrow(/gerekçe/i);
    await revokeCertificate(actor, cert.id, "Devam koşulu sonradan sağlanmadığı anlaşıldı");
    const verified = await findForVerification(number);
    expect(verified).toMatchObject({ status: "REVOKED" });
    expect(verified?.revokedAt).toBeInstanceOf(Date);
    await expect(revokeCertificate(actor, cert.id, "İkinci kez iptal denemesi yapılıyor")).rejects.toThrow(/zaten iptal/);

    // Başka etkinliğin organizatörü iptal edemez.
    const other = await event();
    const { actor: foreign } = await member(other.id, "ORGANIZER");
    await expect(revokeCertificate(foreign, cert.id, "Yetkisiz iptal denemesi yapılıyor")).rejects.toThrow(/Belge bulunamadı/);
    await prisma.certificate.delete({ where: { id: cert.id } });
  });
});

describeDb("KT-23 HTML5 oyun izoledir", () => {
  it("oyun dosyası yalnızca ayrı oyun kökeninden, kum havuzu başlığıyla ve imzalı bağlantıyla sunulur", async () => {
    process.env.GAMES_ORIGIN = "http://oyun.test.local";
    vi.resetModules();
    const { GET } = await import("@/app/oyun-dosyasi/[token]/[...path]/route");
    const { createGameToken, gameTokenSecret } = await import("@/modules/games/token");
    const prisma = await db();
    const e = await event({ phases: { COMPETITION: [new Date(Date.now() - 86_400_000), new Date(Date.now() + 86_400_000)] } });
    const p = await member(e.id, "PARTICIPANT");
    const t = await team(e.id, "Kum Havuzu", [{ userId: p.user.id }]);
    const g = await game(e.id, t.id, "DRAFT");
    const v = await prisma.gameVersion.create({
      data: { gameId: g.id, number: 1, kind: "HTML5", storagePrefix: `games/${g.id}/1`, entryPath: "index.html", createdById: p.user.id },
    });
    // Oyun dosyası akış olarak gönderilir (Vercel'in 4,5 MB yanıt sınırı akışlı yanıta uygulanmaz).
    s3.getGameObjectStream.mockImplementation(async (key: string) => {
      if (!key.endsWith("/index.html")) return null;
      const bytes = new TextEncoder().encode("<h1>oyun</h1>");
      return { body: new Blob([bytes]).stream(), size: bytes.length };
    });

    const call = (host: string, token: string, path: string[]) =>
      GET(new Request(`http://${host}/oyun-dosyasi/${token}/${path.join("/")}`, { headers: { host } }), { params: Promise.resolve({ token, path }) });
    const token = createGameToken(gameTokenSecret(), v.id);

    const ok = await call("oyun.test.local", token, ["index.html"]);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("<h1>oyun</h1>");
    expect(ok.headers.get("content-length")).toBe("13");
    const csp = ok.headers.get("content-security-policy")!;
    expect(csp).toContain("sandbox allow-scripts");
    expect(csp).not.toContain("allow-same-origin");
    expect(csp).toContain("frame-ancestors http://localhost:3000");
    expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
    expect(ok.headers.get("set-cookie")).toBeNull();

    // Uygulamanın kendi adresinden istenirse yok sayılır; bozuk/süresi dolmuş imza ve dizin dışına çıkma reddedilir.
    expect((await call("localhost:3000", token, ["index.html"])).status).toBe(404);
    expect((await call("oyun.test.local", `${token}x`, ["index.html"])).status).toBe(403);
    const expired = createGameToken(gameTokenSecret(), v.id, new Date(Date.now() - 3 * 3_600_000));
    expect((await call("oyun.test.local", expired, ["index.html"])).status).toBe(403);
    expect((await call("oyun.test.local", token, ["..", "..", "etc", "passwd"])).status).toBe(404);
    delete process.env.GAMES_ORIGIN;
  });
});

describeDb("KT-24 Eş zamanlı oylar tutarlı kalır", () => {
  it("aynı anda gelen oylar eksiksiz sayılır; aynı kişinin eş zamanlı ikinci oyu reddedilir", async () => {
    const { castVote, voteState } = await import("@/modules/votes/service");
    const prisma = await db();
    const e = await event();
    const maker = await member(e.id, "PARTICIPANT");
    const t = await team(e.id, "Oylanan", [{ userId: maker.user.id }]);
    const g = await game(e.id, t.id, "PUBLISHED");
    const voters = await Promise.all(Array.from({ length: 20 }, () => user()));

    const results = await Promise.allSettled(voters.map((v) => castVote(v.id, g.id, null)));
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(0);
    expect(await prisma.publicVote.count({ where: { gameId: g.id } })).toBe(20);
    expect((await voteState(g.id, null)).total).toBe(20);

    const twice = await Promise.allSettled([castVote(voters[0]!.id, g.id, null), castVote(voters[0]!.id, g.id, null)]);
    expect(twice.every((r) => r.status === "rejected")).toBe(true);
    const lone = await user();
    const race = await Promise.allSettled([castVote(lone.id, g.id, null), castVote(lone.id, g.id, null)]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.publicVote.count({ where: { gameId: g.id } })).toBe(21);
    // Kendi takımının oyununa oy verilemez.
    await expect(castVote(maker.user.id, g.id, null)).rejects.toThrow();
    await prisma.rateLimitHit.deleteMany({ where: { key: { startsWith: "vote:" } } });
  });
});
