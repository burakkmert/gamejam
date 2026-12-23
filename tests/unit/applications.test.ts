import { describe, expect, it } from "vitest";
import type { EventActor } from "@/lib/authz/permissions";
import { ValidationError } from "@/lib/errors";
import { MAX_EMAIL_ATTEMPTS, SENDING_TIMEOUT_MS, processEmailQueue, retryDelayMs, type QueueRow, type QueueStore } from "@/lib/mail/queue-core";
import { canAccessFile, type FileAccessContext } from "@/lib/storage/access";
import { safeFileName, storageKey, validateUpload } from "@/lib/storage/validate";
import { isAllowedStudentEmail } from "@/modules/accounts/email-domain";
import { applicationSchema } from "@/modules/applications/application.schema";
import { fieldName, validateDynamicAnswers, type DynamicField } from "@/modules/applications/dynamic-fields";
import { applicationBlocker } from "@/modules/applications/eligibility";

const bytes = (...values: number[]) => new Uint8Array([...values, ...new Array(32).fill(0)]);
const PDF_HEAD = bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37);
const PNG_HEAD = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

describe("dosya yükleme kontrolleri", () => {
  it("gerçek PDF'i kabul eder, adını güvenli hale getirir", () => {
    const result = validateUpload("transcript", { name: "../../etc/transkript.PDF", size: PDF_HEAD.length, bytes: PDF_HEAD }, "transcript");
    expect(result.mime).toBe("application/pdf");
    expect(result.originalName).toBe("transkript.pdf");
    expect(result.sha256).toHaveLength(64);
  });

  it("uzantısı .pdf olsa bile içeriği PDF olmayan dosyayı reddeder", () => {
    expect(() =>
      validateUpload("transcript", { name: "virus.pdf", size: PNG_HEAD.length, bytes: PNG_HEAD }, "transcript"),
    ).toThrow(ValidationError);
  });

  it("10 MB'tan büyük transkripti ve boş dosyayı reddeder", () => {
    const big = { name: "a.pdf", size: 10 * 1024 * 1024 + 1, bytes: PDF_HEAD };
    expect(() => validateUpload("transcript", big, "transcript")).toThrow(/10 MB/);
    expect(() => validateUpload("transcript", { name: "a.pdf", size: 0, bytes: new Uint8Array() }, "transcript")).toThrow(/boş/);
  });

  it("görsellerde PNG'yi kabul eder, PDF'i reddeder", () => {
    expect(validateUpload("image", { name: "logo.png", size: PNG_HEAD.length, bytes: PNG_HEAD }, "logo").ext).toBe("png");
    expect(() => validateUpload("image", { name: "logo.png", size: PDF_HEAD.length, bytes: PDF_HEAD }, "logo")).toThrow(
      ValidationError,
    );
  });

  it("dosya adından tehlikeli karakterleri atar ve depolama anahtarında kullanıcı girdisi kullanmaz", () => {
    expect(safeFileName('rapor<script>"x".exe', "pdf")).toBe("raporscriptx.pdf");
    expect(safeFileName("", "pdf")).toBe("dosya.pdf");
    const key = storageKey("transcript", "pdf", new Date("2027-03-01T00:00:00Z"));
    expect(key).toMatch(/^transcript\/2027\/[0-9a-f-]{36}\.pdf$/);
  });
});

describe("özel dosya erişimi (kabul testi 06)", () => {
  const transcript = {
    bucket: "PRIVATE" as const,
    uploadedById: "ogrenci1",
    eventId: "e1",
    deletedAt: null,
    storageKey: "transcript/2027/a.pdf",
  };
  const actor = (roles: EventActor["roles"], eventId = "e1"): EventActor => ({
    userId: "x",
    isSystemAdmin: false,
    eventId,
    eventStatus: "PUBLISHED",
    roles,
  });
  const ctx = (over: Partial<FileAccessContext>): FileAccessContext => ({
    file: transcript,
    user: { id: "baska", isSystemAdmin: false },
    eventActor: null,
    ...over,
  });

  it("sahibi kendi transkriptini açabilir", () => {
    expect(canAccessFile(ctx({ user: { id: "ogrenci1", isSystemAdmin: false } }))).toBe(true);
  });

  it("başka bir öğrenci açamaz", () => {
    expect(canAccessFile(ctx({ eventActor: actor(["APPLICANT"]) }))).toBe(false);
  });

  it("o etkinliğin organizatörü açabilir, başka etkinliğin organizatörü açamaz", () => {
    expect(canAccessFile(ctx({ eventActor: actor(["ORGANIZER"]) }))).toBe(true);
    expect(canAccessFile(ctx({ eventActor: actor(["ORGANIZER"], "e2") }))).toBe(false);
  });

  it("eğitmen ve jüri transkript göremez", () => {
    expect(canAccessFile(ctx({ eventActor: actor(["INSTRUCTOR", "JURY"]) }))).toBe(false);
  });

  it("giriş yapmamış kişi özel dosyayı açamaz, herkese açık logoyu açabilir", () => {
    expect(canAccessFile(ctx({ user: null }))).toBe(false);
    expect(canAccessFile(ctx({ user: null, file: { ...transcript, bucket: "PUBLIC" } }))).toBe(true);
  });

  it("eğitim materyalini o etkinliğin katılımcısı açar, transkripti açamaz", () => {
    const material = { ...transcript, uploadedById: "egitmen1", storageKey: "material/2027/b.pdf" };
    expect(canAccessFile(ctx({ file: material, eventActor: actor(["PARTICIPANT"]) }))).toBe(true);
    expect(canAccessFile(ctx({ file: material, eventActor: actor(["PARTICIPANT"], "e2") }))).toBe(false);
    expect(canAccessFile(ctx({ eventActor: actor(["PARTICIPANT"]) }))).toBe(false);
  });

  it("silinmiş dosyayı kimse açamaz", () => {
    expect(canAccessFile(ctx({ user: { id: "x", isSystemAdmin: true }, file: { ...transcript, deletedAt: new Date() } }))).toBe(false);
  });
});

describe("öğrenci e-postası", () => {
  const domains = ["ogr.balikesir.edu.tr"];
  it("yalnızca izinli alan adını tam eşleşmeyle kabul eder", () => {
    expect(isAllowedStudentEmail("ali@ogr.balikesir.edu.tr", domains)).toBe(true);
    expect(isAllowedStudentEmail("ali@OGR.balikesir.edu.tr", domains)).toBe(true);
    expect(isAllowedStudentEmail("ali@gmail.com", domains)).toBe(false);
    expect(isAllowedStudentEmail("ali@kotu-ogr.balikesir.edu.tr", domains)).toBe(false);
    expect(isAllowedStudentEmail("ali@ogr.balikesir.edu.tr.kotu.com", domains)).toBe(false);
  });
});

describe("başvuru formu", () => {
  const valid = {
    fullName: "Ayşe Yılmaz",
    studentNumber: "202700123",
    phone: "0 (555) 123-45-67",
    departmentId: "d1",
    grade: "2",
    gpa: "3,25",
    category: "PROGRAMMER",
    githubUrl: "https://github.com/ayse-dev/",
    portfolioUrl: "",
    experience: "",
    technologies: "",
    motivation: "Oyun yapmayı seviyorum.",
  };

  it("form değerlerini düzenler: telefon, virgüllü ortalama, GitHub adresi", () => {
    const parsed = applicationSchema.parse(valid);
    expect(parsed.phone).toBe("05551234567");
    expect(parsed.gpa).toBe(3.25);
    expect(parsed.grade).toBe(2);
    expect(parsed.githubUrl).toBe("https://github.com/ayse-dev");
    expect(parsed.portfolioUrl).toBeNull();
  });

  it("4'ten büyük ortalamayı, boş ortalamayı ve github dışı adresi reddeder", () => {
    expect(applicationSchema.safeParse({ ...valid, gpa: "4,5" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...valid, gpa: "" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...valid, githubUrl: "https://gitlab.com/ayse" }).success).toBe(false);
  });

  it("öğrenci numarası ve kategori zorunludur", () => {
    expect(applicationSchema.safeParse({ ...valid, studentNumber: "abc" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...valid, category: "" }).success).toBe(false);
  });
});

describe("dinamik başvuru alanları", () => {
  const fields: DynamicField[] = [
    { id: "f1", label: "Bilgisayar", type: "SELECT", required: true, options: ["Evet", "Hayır"] },
    { id: "f2", label: "Takım arkadaşı", type: "TEXT", required: false, options: [] },
    { id: "f3", label: "KVKK", type: "CHECKBOX", required: true, options: [] },
    { id: "f4", label: "Site", type: "URL", required: false, options: [] },
  ];
  const reader = (values: Record<string, string>) => (name: string) => values[name] ?? null;

  it("geçerli cevapları toplar, boş isteğe bağlı alanı atlar", () => {
    const { answers, errors } = validateDynamicAnswers(
      fields,
      reader({ [fieldName("f1")]: "Evet", [fieldName("f3")]: "on" }),
    );
    expect(errors).toEqual({});
    expect(answers).toEqual([
      { fieldId: "f1", value: "Evet" },
      { fieldId: "f3", value: "Evet" },
    ]);
  });

  it("zorunlu alanı, listede olmayan seçeneği ve geçersiz adresi reddeder", () => {
    const { errors } = validateDynamicAnswers(
      fields,
      reader({ [fieldName("f1")]: "Belki", [fieldName("f4")]: "javascript:alert(1)" }),
    );
    expect(Object.keys(errors).sort()).toEqual([fieldName("f1"), fieldName("f3"), fieldName("f4")].sort());
  });
});

describe("başvuru yapılabilirliği", () => {
  const base = {
    eventStatus: "PUBLISHED" as const,
    applicationPhaseOpen: true,
    emailVerified: true,
    emailDomainAllowed: true,
    allowedDomain: "ogr.balikesir.edu.tr",
  };
  it("her koşul sağlanınca engel yoktur", () => {
    expect(applicationBlocker(base)).toBeNull();
  });
  it("başvuru dönemi kapalıysa, alan adı uymuyorsa ya da e-posta doğrulanmamışsa engeller", () => {
    expect(applicationBlocker({ ...base, applicationPhaseOpen: false })).toMatch(/dönemi/);
    expect(applicationBlocker({ ...base, emailDomainAllowed: false })).toMatch(/ogr\.balikesir\.edu\.tr/);
    expect(applicationBlocker({ ...base, emailVerified: false })).toMatch(/doğrula/);
    expect(applicationBlocker({ ...base, eventStatus: "ARCHIVED" })).not.toBeNull();
  });
});

describe("e-posta kuyruğu (kabul testi 04)", () => {
  function memoryQueue(rows: QueueRow[]) {
    const state = new Map(rows.map((r) => [r.id, { ...r, sendAfter: new Date(0), lastError: null as string | null }]));
    const store: QueueStore = {
      async findDue(now) {
        // Veritabanı gibi kopya döner; aynı nesne paylaşılmaz.
        return [...state.values()]
          .filter((r) => r.status !== "SENT" && r.attempts < MAX_EMAIL_ATTEMPTS && r.sendAfter <= now)
          .map((r) => ({ ...r }));
      },
      async claim(row, staleAt) {
        const current = state.get(row.id)!;
        if (current.status !== row.status || current.attempts !== row.attempts) return false;
        Object.assign(current, { status: "SENDING", attempts: row.attempts + 1, sendAfter: staleAt });
        return true;
      },
      async markSent(id, attempts) {
        Object.assign(state.get(id)!, { status: "SENT", attempts });
      },
      async markFailed(id, attempts, error, retryAt) {
        Object.assign(state.get(id)!, { status: "FAILED", attempts, lastError: error, sendAfter: retryAt });
      },
    };
    return { store, state };
  }
  const row = (id: string): QueueRow => ({ id, to: `${id}@x.com`, subject: "s", text: "t", html: null, status: "PENDING", attempts: 0 });

  it("SMTP hata verirse e-posta FAILED olur ve hata kaydedilir; sonra yeniden denenip gönderilir", async () => {
    const { store, state } = memoryQueue([row("a")]);
    const now = new Date("2027-03-01T10:00:00Z");
    let smtpDown = true;
    const mailer = {
      async send() {
        if (smtpDown) throw new Error("SMTP bağlantısı reddedildi");
      },
    };

    expect(await processEmailQueue(mailer, store, { now })).toEqual({ sent: 0, failed: 1 });
    expect(state.get("a")).toMatchObject({ status: "FAILED", attempts: 1, lastError: "SMTP bağlantısı reddedildi" });

    // Bekleme süresi dolmadan tekrar denenmez.
    expect(await processEmailQueue(mailer, store, { now })).toEqual({ sent: 0, failed: 0 });

    smtpDown = false;
    const later = new Date(now.getTime() + retryDelayMs(1) + 1);
    expect(await processEmailQueue(mailer, store, { now: later })).toEqual({ sent: 1, failed: 0 });
    expect(state.get("a")).toMatchObject({ status: "SENT", attempts: 2 });
  });

  it("aynı e-posta iki işlem tarafından iki kez gönderilmez", async () => {
    const { store } = memoryQueue([row("a")]);
    const sent: string[] = [];
    const mailer = {
      async send(m: { to: string }) {
        sent.push(m.to);
      },
    };
    await Promise.all([processEmailQueue(mailer, store), processEmailQueue(mailer, store)]);
    expect(sent).toEqual(["a@x.com"]);
  });

  it("gönderim yarım kalırsa süre dolana kadar beklenir, sonra yeniden denenir", async () => {
    const { store, state } = memoryQueue([row("a")]);
    const now = new Date("2027-03-01T10:00:00Z");
    // Sunucu e-postayı aldıktan sonra kapandı: durum SENDING olarak kaldı.
    await store.claim(row("a"), new Date(now.getTime() + SENDING_TIMEOUT_MS));
    const mailer = { async send() {} };

    expect(await processEmailQueue(mailer, store, { now })).toEqual({ sent: 0, failed: 0 });
    const later = new Date(now.getTime() + SENDING_TIMEOUT_MS);
    expect(await processEmailQueue(mailer, store, { now: later })).toEqual({ sent: 1, failed: 0 });
    expect(state.get("a")).toMatchObject({ status: "SENT", attempts: 2 });
  });

  it("bekleme süresi her denemede artar ve bir günü geçmez", () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(4 * 60_000);
    expect(retryDelayMs(3)).toBe(16 * 60_000);
    expect(retryDelayMs(20)).toBe(24 * 60 * 60_000);
  });
});
