// Galeri: yükleme, beğeni, yorum, etiket, bildirim ve moderasyon, canlı duvar (sunucu).

import { audit } from "@/lib/audit";
import { getCurrentSession } from "@/lib/auth/server";
import { can, type EventActor } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { prisma } from "@/lib/db";
import { pageWindow } from "@/lib/pagination";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isFilled, storeUpload } from "@/lib/storage/files";
import { notify } from "@/modules/notify/service";
import { canRemoveTag, canViewPost, dayRange, type MediaViewer } from "./rules";

const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === "P2002";

/** Görüntüleyenin durumu: giriş yapmamış ziyaretçi, etkinlik üyesi ya da organizatör. */
export async function mediaViewer(eventId: string): Promise<MediaViewer & { actor: EventActor | null }> {
  const session = await getCurrentSession();
  if (!session) return { userId: null, isMember: false, canModerate: false, actor: null };
  try {
    const actor = await getEventActor(eventId);
    return { userId: session.user.id, isMember: true, canModerate: can(actor, "gallery.moderate"), actor };
  } catch {
    return { userId: session.user.id, isMember: false, canModerate: false, actor: null };
  }
}

/** Sorguda uygulanan görünürlük filtresi (gösterilmeyecek gönderi veritabanından hiç okunmaz). */
function visibilityWhere(viewer: MediaViewer) {
  if (viewer.canModerate) return {};
  const visible = { status: "VISIBLE" as const, ...(viewer.isMember ? {} : { visibility: "PUBLIC" as const }) };
  return viewer.userId ? { OR: [visible, { authorId: viewer.userId }] } : visible;
}

export function listAlbums(eventId: string) {
  return prisma.mediaAlbum.findMany({ where: { eventId }, orderBy: { name: "asc" }, include: { _count: { select: { posts: true } } } });
}

export const GALLERY_PAGE_SIZE = 24;

/** Galeri gönderileri, en yeniler önce, sayfa sayfa. Görünürlük kuralı sayım ve listede aynıdır. */
export async function listPosts(eventId: string, viewer: MediaViewer, filter: { albumId?: string; day?: string; page?: number }) {
  const range = dayRange(filter.day);
  const where = {
    eventId,
    ...visibilityWhere(viewer),
    ...(filter.albumId ? { albumId: filter.albumId } : {}),
    ...(range ? { createdAt: range } : {}),
  };
  const total = await prisma.mediaPost.count({ where });
  const win = pageWindow(total, filter.page ?? 1, GALLERY_PAGE_SIZE);
  const posts = await prisma.mediaPost.findMany({
    where,
    include: { author: { select: { name: true } }, _count: { select: { likes: true, comments: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: win.skip,
    take: win.take,
  });
  return { posts, total, page: win.current, pages: win.pages };
}

export async function createPost(
  actor: EventActor,
  input: { caption: string; visibility: "PUBLIC" | "EVENT"; albumId: string },
  file: FormDataEntryValue | null,
) {
  if (!isFilled(file)) throw new ValidationError("Fotoğraf ya da video seçin.", { file: ["Dosya seçin."] });
  await consumeRateLimit(`gallery:upload:${actor.userId}`, { limit: 30, windowMs: 60 * 60 * 1000 });
  if (input.albumId && !(await prisma.mediaAlbum.findFirst({ where: { id: input.albumId, eventId: actor.eventId } }))) {
    throw new NotFoundError("Albüm bulunamadı.");
  }
  const isVideo = file.type === "video/mp4" || file.name.toLowerCase().endsWith(".mp4");
  const stored = await storeUpload({
    file,
    kind: isVideo ? "video" : "image",
    bucket: "PRIVATE",
    field: "file",
    uploadedById: actor.userId,
    eventId: actor.eventId,
  });
  const post = await prisma.mediaPost.create({
    data: {
      eventId: actor.eventId,
      authorId: actor.userId,
      kind: isVideo ? "VIDEO" : "IMAGE",
      fileId: stored.id,
      caption: input.caption,
      visibility: input.visibility,
      albumId: input.albumId || null,
    },
  });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "gallery.posted", entityType: "MediaPost", entityId: post.id });
  return post;
}

/** Tek gönderi. Görme yetkisi yoksa 404 (gönderinin varlığı sızmaz). */
export async function getPost(eventId: string, postId: string, viewer: MediaViewer) {
  const post = await prisma.mediaPost.findFirst({
    where: { id: postId, eventId },
    include: {
      author: { select: { id: true, name: true } },
      album: { select: { name: true } },
      comments: { include: { author: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
      tags: { include: { user: { select: { id: true, name: true } }, team: { select: { id: true, name: true } } } },
      _count: { select: { likes: true } },
    },
  });
  if (!post || !canViewPost(post, viewer)) throw new NotFoundError("Gönderi bulunamadı.");
  const liked = viewer.userId
    ? (await prisma.mediaLike.findUnique({ where: { postId_userId: { postId: post.id, userId: viewer.userId } } })) !== null
    : false;
  return { ...post, liked };
}

async function requireViewable(eventId: string, postId: string) {
  const viewer = await mediaViewer(eventId);
  if (!viewer.userId) throw new ForbiddenError("Bu işlem için giriş yapmalısınız.");
  const post = await prisma.mediaPost.findFirst({ where: { id: postId, eventId } });
  if (!post || !canViewPost(post, viewer)) throw new NotFoundError("Gönderi bulunamadı.");
  return { viewer: viewer as MediaViewer & { userId: string; actor: EventActor | null }, post };
}

export async function toggleLike(eventId: string, postId: string): Promise<boolean> {
  const { viewer } = await requireViewable(eventId, postId);
  const removed = await prisma.mediaLike.deleteMany({ where: { postId, userId: viewer.userId } });
  if (removed.count > 0) return false;
  try {
    await prisma.mediaLike.create({ data: { postId, userId: viewer.userId } });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
  return true;
}

export async function addComment(eventId: string, postId: string, body: string) {
  const { viewer, post } = await requireViewable(eventId, postId);
  await consumeRateLimit(`gallery:comment:${viewer.userId}`, { limit: 20, windowMs: 10 * 60 * 1000 });
  await prisma.mediaComment.create({ data: { postId, authorId: viewer.userId, body } });
  if (post.authorId !== viewer.userId) {
    await notify(prisma, [post.authorId], { eventId, title: "Gönderinize yorum yapıldı", body: body.slice(0, 140), link: null });
  }
}

/** Kişi ya da takım etiketi. Etiketlenen kişi etkinliğin üyesi olmalı; kendisine bildirim gider. */
export async function addTag(eventId: string, postId: string, target: { userId?: string; teamId?: string }) {
  const { viewer, post } = await requireViewable(eventId, postId);
  if (!viewer.isMember) throw new ForbiddenError("Yalnızca etkinlik üyeleri etiketleyebilir.");
  if (target.userId) {
    const member = await prisma.eventRoleAssignment.findFirst({ where: { eventId, userId: target.userId } });
    if (!member) throw new NotFoundError("Kişi bulunamadı.");
  }
  if (target.teamId && !(await prisma.team.findFirst({ where: { id: target.teamId, eventId } }))) throw new NotFoundError("Takım bulunamadı.");
  if (!target.userId && !target.teamId) throw new ValidationError("Kişi ya da takım seçin.");
  try {
    await prisma.mediaTag.create({ data: { postId: post.id, userId: target.userId ?? null, teamId: target.teamId ?? null, createdById: viewer.userId } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu etiket zaten var.");
    throw err;
  }
  if (target.userId && target.userId !== viewer.userId) {
    await notify(prisma, [target.userId], { eventId, title: "Bir fotoğrafta etiketlendiniz", body: "Etiketi istemiyorsanız gönderiden kaldırabilirsiniz.", link: null });
  }
}

export async function removeTag(eventId: string, tagId: string) {
  const tag = await prisma.mediaTag.findFirst({ where: { id: tagId, post: { eventId } }, include: { post: true } });
  if (!tag) throw new NotFoundError("Etiket bulunamadı.");
  const viewer = await mediaViewer(eventId);
  if (!canRemoveTag(tag, tag.post.authorId, viewer)) throw new ForbiddenError("Bu etiketi kaldıramazsınız.");
  await prisma.mediaTag.delete({ where: { id: tag.id } });
}

export async function reportPost(eventId: string, postId: string, reason: string) {
  const { viewer } = await requireViewable(eventId, postId);
  await consumeRateLimit(`gallery:report:${viewer.userId}`, { limit: 10, windowMs: 60 * 60 * 1000 });
  try {
    await prisma.mediaReport.create({ data: { postId, reporterId: viewer.userId, reason } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu gönderiyi zaten bildirdiniz.");
    throw err;
  }
}

// ── Moderasyon (organizatör) ────────────────────────────────────

export function moderationQueue(eventId: string) {
  return prisma.mediaReport.findMany({
    where: { status: "OPEN", post: { eventId } },
    include: { post: { select: { id: true, caption: true, kind: true, status: true, author: { select: { name: true } } } }, reporter: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export function hiddenPosts(eventId: string) {
  return prisma.mediaPost.findMany({ where: { eventId, status: "HIDDEN" }, include: { author: { select: { name: true } } }, orderBy: { createdAt: "desc" } });
}

async function resolveReports(postId: string, actor: EventActor, resolution: string) {
  await prisma.mediaReport.updateMany({
    where: { postId, status: "OPEN" },
    data: { status: "RESOLVED", resolution, resolvedById: actor.userId, resolvedAt: new Date() },
  });
}

export async function moderatePost(actor: EventActor, postId: string, decision: "hide" | "delete" | "keep" | "restore", reason: string) {
  const post = await prisma.mediaPost.findFirst({ where: { id: postId, eventId: actor.eventId } });
  if (!post) throw new NotFoundError("Gönderi bulunamadı.");
  if (decision === "hide") {
    await prisma.mediaPost.update({ where: { id: post.id }, data: { status: "HIDDEN", hiddenReason: reason || "Uygunsuz içerik" } });
    await resolveReports(post.id, actor, "gizlendi");
  } else if (decision === "restore") {
    await prisma.mediaPost.update({ where: { id: post.id }, data: { status: "VISIBLE", hiddenReason: null } });
  } else if (decision === "keep") {
    await resolveReports(post.id, actor, "uygun bulundu");
  } else {
    await resolveReports(post.id, actor, "silindi");
    await prisma.mediaPost.delete({ where: { id: post.id } });
    await prisma.fileObject.updateMany({ where: { id: { in: [post.fileId, post.thumbFileId ?? ""] } }, data: { deletedAt: new Date() } });
  }
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: `gallery.${decision}`, entityType: "MediaPost", entityId: post.id, after: { reason } });
}

export async function createAlbum(actor: EventActor, name: string) {
  try {
    await prisma.mediaAlbum.create({ data: { eventId: actor.eventId, name } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu adla bir albüm var.");
    throw err;
  }
}

// ── Canlı duvar ve küçük görseller ──────────────────────────────

/** Canlı duvar: görüntüleyenin görebildiği en yeni görünür gönderiler. */
export async function wallFeed(eventId: string, viewer: MediaViewer) {
  const posts = await prisma.mediaPost.findMany({
    where: { eventId, status: "VISIBLE", ...(viewer.isMember || viewer.canModerate ? {} : { visibility: "PUBLIC" }) },
    include: { author: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 24,
  });
  return posts.map((p) => ({
    id: p.id,
    kind: p.kind,
    caption: p.caption,
    author: p.author.name,
    createdAt: p.createdAt.toISOString(),
    src: `/api/galeri/${p.id}/${p.kind === "IMAGE" ? "kucuk" : "orijinal"}`,
  }));
}
