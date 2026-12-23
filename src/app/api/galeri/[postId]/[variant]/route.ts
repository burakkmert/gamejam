// Galeri dosyası. Görme yetkisi gönderinin görünürlüğüne göre her istekte kontrol edilir;
// izin varsa 5 dakika geçerli imzalı bağlantıya yönlendirilir, yoksa 404.

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { signedDownloadUrl } from "@/lib/storage/s3";
import { canViewPost } from "@/modules/gallery/rules";
import { mediaViewer } from "@/modules/gallery/service";

const notFound = () => NextResponse.json({ error: { code: "NOT_FOUND", message: "Bulunamadı." } }, { status: 404 });

export async function GET(_request: Request, context: RouteContext<"/api/galeri/[postId]/[variant]">) {
  const { postId, variant } = await context.params;
  const post = await prisma.mediaPost.findUnique({ where: { id: postId }, include: { file: true, thumbFile: true } });
  if (!post) return notFound();
  const viewer = await mediaViewer(post.eventId);
  if (!canViewPost(post, viewer)) return notFound();
  const file = variant === "kucuk" && post.thumbFile ? post.thumbFile : post.file;
  if (file.deletedAt) return notFound();
  const url = await signedDownloadUrl(file.bucket, file.storageKey, { fileName: file.originalName, inline: true });
  const response = NextResponse.redirect(url, 302);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
