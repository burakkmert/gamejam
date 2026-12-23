// Sayfalama gerçek veritabanında: sayfalar çakışmaz ve kayıp yoktur; sayım görünürlük kuralına uyar;
// okunmamış bildirim sayısı yalnızca görünen sayfaya değil bütün bildirimlere göre hesaplanır.

import { afterAll, expect, it } from "vitest";
import { db, describeDb } from "./helpers";
import { cleanup, event, file, user } from "./acceptance/fixtures";

afterAll(cleanup);

describeDb("Sayfalama", () => {
  it("bildirimler 30'arlı sayfalanır, sayfalar çakışmaz; okunmamış sayısı bütün bildirimlerden gelir", async () => {
    const { listNotifications, NOTIFICATIONS_PAGE_SIZE } = await import("@/modules/notify/service");
    const prisma = await db();
    const u = await user();
    const base = Date.now();
    await prisma.notification.createMany({
      data: Array.from({ length: 65 }, (_, i) => ({
        userId: u.id,
        title: `Bildirim ${i}`,
        createdAt: new Date(base - i * 1000),
        readAt: i < 40 ? null : new Date(),
      })),
    });

    const p1 = await listNotifications(u.id, 1);
    const p3 = await listNotifications(u.id, 3);
    expect(p1).toMatchObject({ total: 65, unread: 40, page: 1, pages: 3 });
    expect(p1.items).toHaveLength(NOTIFICATIONS_PAGE_SIZE);
    expect(p1.items[0]!.title).toBe("Bildirim 0");
    expect(p3.items).toHaveLength(5);
    expect(p3.unread).toBe(40);

    const all = [...p1.items, ...(await listNotifications(u.id, 2)).items, ...p3.items].map((n) => n.id);
    expect(new Set(all).size).toBe(65);
    // Aralık dışı sayfa son sayfayı verir.
    expect((await listNotifications(u.id, 99)).page).toBe(3);
  });

  it("galeri sayımı görünürlüğe uyar: ziyaretçi yalnızca herkese açık gönderilerin sayfalarını görür", async () => {
    const { listPosts, GALLERY_PAGE_SIZE } = await import("@/modules/gallery/service");
    const prisma = await db();
    const e = await event();
    const author = await user();
    const f = await file(author.id);
    await prisma.mediaPost.createMany({
      data: Array.from({ length: 30 }, (_, i) => ({
        eventId: e.id,
        authorId: author.id,
        kind: "IMAGE" as const,
        fileId: f.id,
        caption: `Gönderi ${i}`,
        visibility: i % 3 === 0 ? ("EVENT" as const) : ("PUBLIC" as const),
      })),
    });

    const visitor = { userId: null, isMember: false, canModerate: false };
    const member = { userId: author.id, isMember: true, canModerate: false };
    const v1 = await listPosts(e.id, visitor, { page: 1 });
    expect(v1.total).toBe(20);
    expect(v1.pages).toBe(1);
    expect(v1.posts.every((p) => p.visibility === "PUBLIC")).toBe(true);

    const m1 = await listPosts(e.id, member, { page: 1 });
    const m2 = await listPosts(e.id, member, { page: 2 });
    expect(m1).toMatchObject({ total: 30, pages: 2 });
    expect(m1.posts).toHaveLength(GALLERY_PAGE_SIZE);
    expect(m2.posts).toHaveLength(30 - GALLERY_PAGE_SIZE);
    expect(new Set([...m1.posts, ...m2.posts].map((p) => p.id)).size).toBe(30);
  });
});
