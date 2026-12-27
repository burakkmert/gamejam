// E-posta sonradan açılabilir: SMTP yokken kuyruk beklemede kalır ve deneme hakkı harcanmaz; açılınca bağlantısının
// süresi dolmuş e-posta gönderilmez, dolmamış olan gönderilir. Kişi yeni doğrulama bağlantısı isteyebilir.

import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { db, describeDb } from "./helpers";

const to = `kapali-${randomUUID().slice(0, 8)}@ornek.edu.tr`;

afterAll(async () => {
  const prisma = await db();
  await prisma.emailMessage.deleteMany({ where: { to } });
});

describeDb("e-posta gönderimi kapalıyken", () => {
  it("kuyruk beklemede kalır; açılınca süresi dolmuş bağlantı gitmez, geçerli olan gider", async () => {
    const prisma = await db();
    const { enqueueEmail, prismaQueueStore, sendQueuedEmails } = await import("@/lib/mail/queue");
    const { processEmailQueue, LINK_EXPIRED } = await import("@/lib/mail/queue-core");
    const { verifyMail } = await import("@/modules/accounts/register");

    await enqueueEmail(verifyMail(to, "Kapalı", "http://localhost:3000/eposta-dogrula?token=eski", new Date(Date.now() + 1000)));
    await enqueueEmail(verifyMail(to, "Kapalı", "http://localhost:3000/eposta-dogrula?token=yeni", new Date(Date.now() + 24 * 3_600_000)));

    const send = vi.fn(async () => undefined);
    expect(await sendQueuedEmails({ send }, { enabled: false })).toEqual({ sent: 0, failed: 0, disabled: true });
    const waiting = await prisma.emailMessage.findMany({ where: { to } });
    expect(waiting.map((m) => [m.status, m.attempts])).toEqual([
      ["PENDING", 0],
      ["PENDING", 0],
    ]);
    expect(send).not.toHaveBeenCalled();

    // E-posta sonradan açıldı; bu arada ilk bağlantının süresi doldu.
    await new Promise((r) => setTimeout(r, 1100));
    const store = { ...prismaQueueStore, findDue: async (now: Date) => (await prismaQueueStore.findDue(now, 500)).filter((r) => r.to === to) };
    expect(await processEmailQueue({ send }, store)).toEqual({ sent: 1, failed: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    expect((send.mock.calls[0] as unknown as [{ text: string }])[0].text).toContain("token=yeni");

    const rows = await prisma.emailMessage.findMany({ where: { to }, orderBy: { createdAt: "asc" } });
    expect(rows[0]).toMatchObject({ status: "FAILED", lastError: LINK_EXPIRED });
    expect(rows[0].sendAfter.getUTCFullYear()).toBe(9999);
    expect(rows[1].status).toBe("SENT");
  });
});
