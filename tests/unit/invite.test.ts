// Davetle hesap açmanın veritabanından bağımsız kuralları: form şeması, bağlantı durumu,
// gönderim sınırı, davet e-postası ve bağlantının gönderim anında üretilmesi.

import { finalizeMail } from "@/lib/mail/compose";
import { describe, expect, it } from "vitest";
import { processEmailQueue, type QueueRow, type QueueStore } from "@/lib/mail/queue-core";
import {
  canSendInvite,
  eventRoleInviteSchema,
  fillInviteLink,
  INVITE_LINK_SLOT,
  INVITE_TOKEN_TTL_MS,
  inviteLink,
  inviteMail,
  inviteSchema,
  inviteTokenProblem,
  isInvitePending,
  MAX_INVITE_MAILS_PER_HOUR,
} from "@/modules/accounts/invite-rules";

describe("davet formu", () => {
  it("ad, e-posta ve isteğe bağlı etkinlik-rol çiftini alır", () => {
    expect(inviteSchema.parse({ name: " Ayşe Yılmaz ", email: " Ayse@Ornek.EDU " })).toEqual({
      name: "Ayşe Yılmaz",
      email: "ayse@ornek.edu",
      assignment: null,
    });
    expect(inviteSchema.parse({ name: "Ayşe Yılmaz", email: "a@b.co", eventId: "e1", role: "JURY" }).assignment).toEqual({
      eventId: "e1",
      role: "JURY",
    });
  });

  it("etkinlik ile rol birlikte seçilmeli", () => {
    const onlyEvent = inviteSchema.safeParse({ name: "Ayşe Yılmaz", email: "a@b.co", eventId: "e1", role: "" });
    expect(onlyEvent.success).toBe(false);
    expect(onlyEvent.error?.issues[0].path).toEqual(["role"]);
    const onlyRole = inviteSchema.safeParse({ name: "Ayşe Yılmaz", email: "a@b.co", eventId: "", role: "JURY" });
    expect(onlyRole.success).toBe(false);
    expect(onlyRole.error?.issues[0].path).toEqual(["eventId"]);
  });

  it("yalnızca elle atanabilen roller verilebilir; katılımcı ya da sistem yöneticisi verilemez", () => {
    for (const role of ["PARTICIPANT", "APPLICANT", "SYSTEM_ADMIN", "admin"]) {
      expect(inviteSchema.safeParse({ name: "Ayşe Yılmaz", email: "a@b.co", eventId: "e1", role }).success).toBe(false);
      expect(eventRoleInviteSchema.safeParse({ email: "a@b.co", role }).success).toBe(false);
    }
    for (const role of ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"]) {
      expect(eventRoleInviteSchema.safeParse({ email: "a@b.co", role }).success).toBe(true);
    }
  });

  it("formdaki fazladan alanlar (ör. isSystemAdmin) yok sayılır", () => {
    const parsed = inviteSchema.parse({ name: "Ayşe Yılmaz", email: "a@b.co", isSystemAdmin: "on" });
    expect(parsed).not.toHaveProperty("isSystemAdmin");
  });

  it("kısa ya da boş ad reddedilir; geçersiz e-posta reddedilir", () => {
    expect(inviteSchema.safeParse({ name: "Al", email: "a@b.co" }).success).toBe(false);
    expect(inviteSchema.safeParse({ name: "Ayşe Yılmaz", email: "ayse" }).success).toBe(false);
  });
});

describe("davet bağlantısının durumu", () => {
  const now = new Date("2027-03-01T10:00:00Z");
  const valid = { type: "ACTIVATION", usedAt: null, expiresAt: new Date(now.getTime() + 1000), userActive: true, hasPassword: false };

  it("geçerli bağlantı", () => {
    expect(inviteTokenProblem(valid, now)).toBeNull();
  });

  it("yok, başka tür, kullanılmış, süresi dolmuş, pasif ya da zaten etkin hesap geçersizdir", () => {
    expect(inviteTokenProblem(null, now)).toBe("missing");
    expect(inviteTokenProblem({ ...valid, type: "PASSWORD_RESET" }, now)).toBe("wrong-type");
    expect(inviteTokenProblem({ ...valid, usedAt: now }, now)).toBe("used");
    expect(inviteTokenProblem({ ...valid, expiresAt: now }, now)).toBe("expired");
    expect(inviteTokenProblem({ ...valid, expiresAt: new Date(now.getTime() - 1) }, now)).toBe("expired");
    expect(inviteTokenProblem({ ...valid, userActive: false }, now)).toBe("inactive");
    expect(inviteTokenProblem({ ...valid, hasPassword: true }, now)).toBe("already-active");
  });

  it("bağlantı 72 saat geçerlidir", () => {
    expect(INVITE_TOKEN_TTL_MS).toBe(72 * 60 * 60 * 1000);
  });

  it("şifresi belirlenmemiş ve pasif olmayan hesap davet bekler", () => {
    expect(isInvitePending({ passwordHash: null, isActive: true })).toBe(true);
    expect(isInvitePending({ passwordHash: "x", isActive: true })).toBe(false);
    expect(isInvitePending({ passwordHash: null, isActive: false })).toBe(false);
  });

  it("saatlik gönderim sınırı", () => {
    expect(canSendInvite(0)).toBe(true);
    expect(canSendInvite(MAX_INVITE_MAILS_PER_HOUR - 1)).toBe(true);
    expect(canSendInvite(MAX_INVITE_MAILS_PER_HOUR)).toBe(false);
  });
});

describe("davet e-postası", () => {
  const mail = inviteMail({ to: "a@b.co", name: "Ayşe <Yılmaz>", appUrl: "https://jam.example", eventId: "e1", event: { name: "Jam 2027", role: "JURY" } });

  it("kuyruğa yazılan metinde bağlantı yoktur, yalnızca yeri vardır", () => {
    expect(mail.kind).toBe("account.invite");
    expect(mail.text).toContain(INVITE_LINK_SLOT);
    expect(mail.text).not.toContain("/hesap-ac");
    expect(mail.text).toContain("Jam 2027 etkinliğinde Jüri rolüyle");
    expect(mail.text).toContain("72 saat");
    expect(finalizeMail(mail, "https://jam.example").html).toContain("Ayşe &lt;Yılmaz&gt;");
  });

  it("gönderimde bağlantı yerine konur; HTML'de kaçışlıdır", () => {
    const link = inviteLink("https://jam.example/", "a&b");
    expect(link).toBe("https://jam.example/hesap-ac?token=a%26b");
    const filled = fillInviteLink(mail, 'https://x.example/?a=1&b="2"');
    expect(filled.text).toContain('https://x.example/?a=1&b="2"');
    expect(filled.text).not.toContain(INVITE_LINK_SLOT);
    const { html } = finalizeMail({ ...mail, ...filled }, "https://jam.example");
    // Tırnak bağlantının parçası sayılmaz (href'ten taşamaz); kendisi ve & kaçışlanarak yazılır.
    expect(html).toContain('<a href="https://x.example/?a=1&amp;b=">https://x.example/?a=1&amp;b=</a>&quot;2&quot;');
    expect(html).not.toContain(INVITE_LINK_SLOT);
    expect(html).not.toContain('b="2"');
    // Gerçek davet bağlantısı (token) HTML'de tam adresiyle ve kaçışlı görünür.
    const real = finalizeMail({ ...mail, ...fillInviteLink(mail, link) }, "https://jam.example").html;
    expect(real).toContain('<a href="https://jam.example/hesap-ac?token=a%26b">https://jam.example/hesap-ac?token=a%26b</a>');
  });
});

describe("e-posta kuyruğunda gönderim anında hazırlama", () => {
  function store(rows: QueueRow[], prepare: QueueStore["prepare"]) {
    const state = new Map(rows.map((r) => [r.id, { ...r, lastError: null as string | null }]));
    const s: QueueStore = {
      async findDue() {
        return [...state.values()].filter((r) => r.status === "PENDING").map((r) => ({ ...r }));
      },
      async claim(row) {
        Object.assign(state.get(row.id)!, { status: "SENDING", attempts: row.attempts + 1 });
        return true;
      },
      async markSent(id, attempts) {
        Object.assign(state.get(id)!, { status: "SENT", attempts });
      },
      async markFailed(id, attempts, error) {
        Object.assign(state.get(id)!, { status: "FAILED", attempts, lastError: error });
      },
      prepare,
    };
    return { s, state };
  }
  const row = (id: string, text: string): QueueRow => ({ id, kind: "account.invite", to: `${id}@x.co`, subject: "s", text, html: null, status: "PENDING", attempts: 0 });

  it("hazırlanan metin gönderilir; kuyruktaki kayıt değişmez", async () => {
    const sent: string[] = [];
    const { s, state } = store([row("a", `bağlantı: ${INVITE_LINK_SLOT}`)], async (r) => fillInviteLink(r, "https://jam/hesap-ac?token=T"));
    expect(await processEmailQueue({ async send(m) { sent.push(m.text); } }, s)).toEqual({ sent: 1, failed: 0 });
    expect(sent).toEqual(["bağlantı: https://jam/hesap-ac?token=T"]);
    expect(state.get("a")!.text).toBe(`bağlantı: ${INVITE_LINK_SLOT}`);
  });

  it("hazırlama null dönerse (hesap etkinleşmiş) e-posta gönderilmez", async () => {
    const sent: string[] = [];
    const { s, state } = store([row("a", INVITE_LINK_SLOT)], async () => null);
    expect(await processEmailQueue({ async send(m) { sent.push(m.text); } }, s)).toEqual({ sent: 0, failed: 1 });
    expect(sent).toEqual([]);
    expect(state.get("a")).toMatchObject({ status: "FAILED" });
  });
});
