import { describe, expect, it } from "vitest";
import { validateUpload } from "@/lib/storage/validate";
import { createQrToken, nextRefreshAt, QR_WINDOW_MS, verifyQrToken } from "@/modules/trainings/qr-token";
import { DEFAULT_CHECK_IN, isCheckInOpen, isLate, sessionSchema, summarizeAttendance } from "@/modules/trainings/rules";

const SECRET = "test-secret";
const t0 = new Date("2027-03-20T10:00:05Z");

describe("QR yoklama token'ı (kabul testi 08)", () => {
  it("geçerli token'ı kabul eder ve oturumu söyler", () => {
    const token = createQrToken(SECRET, "oturum1", t0);
    expect(verifyQrToken(SECRET, token, t0)).toEqual({ ok: true, sessionId: "oturum1" });
  });

  it("bir sonraki pencerede de kabul eder, iki pencere sonra süresi dolar", () => {
    const token = createQrToken(SECRET, "oturum1", t0);
    expect(verifyQrToken(SECRET, token, new Date(t0.getTime() + QR_WINDOW_MS)).ok).toBe(true);
    expect(verifyQrToken(SECRET, token, new Date(t0.getTime() + 2 * QR_WINDOW_MS))).toEqual({ ok: false, reason: "expired" });
  });

  it("gelecekteki pencere için üretilmiş token'ı reddeder", () => {
    const future = createQrToken(SECRET, "oturum1", new Date(t0.getTime() + 5 * QR_WINDOW_MS));
    expect(verifyQrToken(SECRET, future, t0)).toEqual({ ok: false, reason: "expired" });
  });

  it("oturum kimliği değiştirilmiş ya da başka anahtarla imzalanmış token'ı reddeder", () => {
    const token = createQrToken(SECRET, "oturum1", t0);
    const [, w, sig] = token.split(".");
    expect(verifyQrToken(SECRET, `oturum2.${w}.${sig}`, t0)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyQrToken("baska-anahtar", token, t0)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("bozuk token'ı reddeder", () => {
    expect(verifyQrToken(SECRET, "abc", t0)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyQrToken(SECRET, "a.x.y", t0)).toEqual({ ok: false, reason: "malformed" });
  });

  it("ekrandaki kodu bir sonraki dakikanın başında yeniler", () => {
    expect(nextRefreshAt(t0).toISOString()).toBe("2027-03-20T10:01:00.000Z");
  });
});

describe("yoklama aralığı", () => {
  const session = { startsAt: new Date("2027-03-20T10:00:00Z"), endsAt: new Date("2027-03-20T13:00:00Z") };
  it("oturumdan 15 dk önce açılır, bitişten 15 dk sonra kapanır", () => {
    expect(isCheckInOpen(session, DEFAULT_CHECK_IN, new Date("2027-03-20T09:44:00Z"))).toBe(false);
    expect(isCheckInOpen(session, DEFAULT_CHECK_IN, new Date("2027-03-20T09:46:00Z"))).toBe(true);
    expect(isCheckInOpen(session, DEFAULT_CHECK_IN, new Date("2027-03-20T13:14:00Z"))).toBe(true);
    expect(isCheckInOpen(session, DEFAULT_CHECK_IN, new Date("2027-03-20T13:16:00Z"))).toBe(false);
  });
  it("açılma ve kapanma süresi etkinlik ayarından gelir", () => {
    const settings = { ...DEFAULT_CHECK_IN, checkInBeforeMinutes: 30, checkInAfterMinutes: 0 };
    expect(isCheckInOpen(session, settings, new Date("2027-03-20T09:31:00Z"))).toBe(true);
    expect(isCheckInOpen(session, settings, new Date("2027-03-20T13:01:00Z"))).toBe(false);
  });
  it("izin verilen süre dolana kadar okutan zamanında, sonra okutan geç sayılır", () => {
    expect(isLate(session, DEFAULT_CHECK_IN, new Date("2027-03-20T10:10:00Z"))).toBe(false);
    expect(isLate(session, DEFAULT_CHECK_IN, new Date("2027-03-20T10:10:01Z"))).toBe(true);
    expect(isLate(session, { ...DEFAULT_CHECK_IN, lateAfterMinutes: 20 }, new Date("2027-03-20T10:15:00Z"))).toBe(false);
  });
});

describe("devam oranı", () => {
  const now = new Date("2027-04-01T00:00:00Z");
  const sessions = [
    { id: "a", endsAt: new Date("2027-03-01T13:00:00Z") },
    { id: "b", endsAt: new Date("2027-03-08T13:00:00Z") },
    { id: "c", endsAt: new Date("2027-03-15T13:00:00Z") },
    { id: "d", endsAt: new Date("2027-03-22T13:00:00Z") },
    { id: "gelecek", endsAt: new Date("2027-05-01T13:00:00Z") },
  ];

  it("var ve geç katılım sayılır, kaydı olmayan bitmiş oturum yok sayılır, gelecekteki oturum hesaba girmez", () => {
    const s = summarizeAttendance(
      sessions,
      [
        { sessionId: "a", status: "PRESENT" },
        { sessionId: "b", status: "LATE" },
        { sessionId: "c", status: "ABSENT" },
      ],
      0.7,
      now,
    );
    expect(s).toMatchObject({ held: 4, attended: 2, excused: 0, rate: 0.5, meetsThreshold: false });
  });

  it("mazeretli oturum paydadan düşülür", () => {
    const s = summarizeAttendance(
      sessions,
      [
        { sessionId: "a", status: "PRESENT" },
        { sessionId: "b", status: "PRESENT" },
        { sessionId: "c", status: "PRESENT" },
        { sessionId: "d", status: "EXCUSED" },
      ],
      0.7,
      now,
    );
    expect(s.rate).toBe(1);
    expect(s.meetsThreshold).toBe(true);
  });

  it("eşiğe yakın olanı işaretler", () => {
    const s = summarizeAttendance(
      sessions.slice(0, 4),
      [
        { sessionId: "a", status: "PRESENT" },
        { sessionId: "b", status: "PRESENT" },
        { sessionId: "c", status: "PRESENT" },
      ],
      0.7,
      now,
    );
    expect(s.rate).toBe(0.75);
    expect(s.nearThreshold).toBe(true);
  });
});

describe("eğitim oturumu formu", () => {
  it("planlanan süreyi hesaplar", () => {
    const parsed = sessionSchema.parse({ title: "Godot", startsAt: "2027-03-20T10:00", endsAt: "2027-03-20T13:30" });
    expect(parsed.plannedMinutes).toBe(210);
  });
  it("bitişi başlangıçtan önce olan oturumu reddeder", () => {
    expect(sessionSchema.safeParse({ title: "Godot", startsAt: "2027-03-20T10:00", endsAt: "2027-03-20T09:00" }).success).toBe(false);
  });
});

describe("eğitim materyali yükleme", () => {
  const head = (...b: number[]) => new Uint8Array([...b, ...new Array(32).fill(0)]);
  it("ZIP imzalı .pptx dosyasını sunum olarak tanır", () => {
    const zip = head(0x50, 0x4b, 0x03, 0x04);
    const r = validateUpload("material", { name: "sunum.pptx", size: zip.length, bytes: zip }, "file");
    expect(r.ext).toBe("pptx");
    expect(r.mime).toContain("presentationml");
    expect(r.originalName).toBe("sunum.pptx");
  });
  it("MP4 videoyu kabul eder, çalıştırılabilir dosyayı reddeder", () => {
    const mp4 = head(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70);
    expect(validateUpload("material", { name: "ders.mp4", size: mp4.length, bytes: mp4 }, "file").mime).toBe("video/mp4");
    const exe = head(0x4d, 0x5a);
    expect(() => validateUpload("material", { name: "kod.zip", size: exe.length, bytes: exe }, "file")).toThrow();
  });
});
