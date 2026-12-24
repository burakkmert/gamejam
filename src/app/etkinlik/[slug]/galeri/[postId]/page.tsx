import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { RoomTrail } from "@/components/room/page-head";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { getEventBySlug } from "@/modules/events/queries";
import { canRemoveTag } from "@/modules/gallery/rules";
import { getPost, mediaViewer } from "@/modules/gallery/service";
import { commentAction, likeAction, removeTagAction, reportAction, tagAction } from "../actions";

export const metadata: Metadata = { title: "Anı Duvarı: paylaşım" };

export default function PostPage({ params }: PageProps<"/etkinlik/[slug]/galeri/[postId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string; postId: string }> }) {
  const { slug, postId } = await params;
  const event = await getEventBySlug(slug);
  if (!event) notFound();
  const viewer = await mediaViewer(event.id);
  const post = await getPost(event.id, postId, viewer).catch((err: unknown) => {
    if (err instanceof NotFoundError) notFound();
    throw err;
  });
  const tagOptions = viewer.isMember
    ? await Promise.all([
        prisma.eventRoleAssignment.findMany({ where: { eventId: event.id }, distinct: ["userId"], select: { user: { select: { id: true, name: true } } } }),
        prisma.team.findMany({ where: { eventId: event.id }, select: { id: true, name: true } }),
      ]).then(([people, teams]) => [
        { value: "", label: "Seçin" },
        ...teams.map((t) => ({ value: `team:${t.id}`, label: `Takım: ${t.name}` })),
        ...people.map((p) => ({ value: `user:${p.user.id}`, label: p.user.name })),
      ])
    : [];

  return (
    <>
      <RoomTrail zone="gallery" />
      <Link href={`/etkinlik/${slug}/galeri`} className="w-fit text-sm font-bold underline-offset-4 hover:underline">
        ← Anı Duvarı’na dön
      </Link>
      {post.status === "HIDDEN" && (
        <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">Bu paylaşım gizlendi: {post.hiddenReason}</p>
      )}
      {post.kind === "IMAGE" ? (
        // eslint-disable-next-line @next/next/no-img-element -- erişim kontrollü adres
        <img src={`/api/galeri/${post.id}/orijinal`} alt={post.caption || `${post.author.name} paylaşımı`} className="w-full rounded-[20px] border-2 border-[var(--oda-kenar)]" />
      ) : (
        <video src={`/api/galeri/${post.id}/orijinal`} controls preload="metadata" className="w-full rounded-[20px]">
          <track kind="captions" />
        </video>
      )}
      <div className="flex flex-col gap-1">
        {post.caption && <p className="text-lg font-bold">{post.caption}</p>}
        <p className="text-sm text-zinc-500">
          {post.author.name} · {formatDateTime(post.createdAt)}
          {post.album ? ` · ${post.album.name}` : ""} · {post.visibility === "PUBLIC" ? "Herkese açık" : "Etkinliğe özel"}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {viewer.userId ? (
          <ActionForm action={likeAction.bind(null, event.id, post.id)}>
            <SubmitButton variant="secondary">{post.liked ? `♥ Beğendin (${post._count.likes})` : `♡ Beğen (${post._count.likes})`}</SubmitButton>
          </ActionForm>
        ) : (
          <span className="text-sm text-zinc-500">♥ {post._count.likes}</span>
        )}
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-extrabold">Etiketler</h2>
        {post.tags.length === 0 ? (
          <p className="text-sm text-zinc-500">Etiket yok.</p>
        ) : (
          <ul className="flex flex-wrap gap-2 text-sm">
            {post.tags.map((t) => (
              <li key={t.id} className="gj-cip py-1 text-sm">
                {t.team ? `Takım: ${t.team.name}` : t.user?.name}
                {canRemoveTag(t, post.authorId, viewer) && (
                  <ActionForm action={removeTagAction.bind(null, event.id, t.id)}>
                    <SubmitButton variant="secondary">Kaldır</SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
        {viewer.isMember && (
          <ActionForm action={tagAction.bind(null, event.id, post.id)} className="flex flex-wrap items-end gap-2" resetOnSuccess>
            <Select name="target" label="Kişi ya da takım etiketle" options={tagOptions} />
            <SubmitButton variant="secondary">Etiketle</SubmitButton>
          </ActionForm>
        )}
      </section>

      <section className="gj-kart flex flex-col gap-3 p-5">
        <h2 className="text-xl font-extrabold">Yorumlar ({post.comments.length})</h2>
        <ul className="flex flex-col gap-2 text-sm">
          {post.comments.map((c) => (
            <li key={c.id}>
              <span className="font-bold">{c.author.name}</span> <span className="text-xs text-zinc-500">{formatDateTime(c.createdAt)}</span>
              <p className="whitespace-pre-line">{c.body}</p>
            </li>
          ))}
        </ul>
        {viewer.userId ? (
          <ActionForm action={commentAction.bind(null, event.id, post.id)} resetOnSuccess>
            <Field name="body" label="Yorum yaz" />
            <SubmitButton>Gönder</SubmitButton>
          </ActionForm>
        ) : (
          <Link href="/giris" className="text-sm underline">
            Yorum yapmak için giriş yapın
          </Link>
        )}
      </section>

      {viewer.userId && (
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-500">Uygunsuz içerik bildir</summary>
          <ActionForm action={reportAction.bind(null, event.id, post.id)} className="mt-2 flex flex-wrap items-end gap-2" resetOnSuccess>
            <Field name="reason" label="Neden?" />
            <SubmitButton variant="danger" confirm="Gönderi uygunsuz içerik olarak yöneticilere bildirilir.">Bildir</SubmitButton>
          </ActionForm>
        </details>
      )}
    </>
  );
}
