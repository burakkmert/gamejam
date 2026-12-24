import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Field, FileField, Select, SubmitButton } from "@/components/form";
import { Pager } from "@/components/pager";
import { RoomPageHead } from "@/components/room/page-head";
import { can } from "@/lib/authz/permissions";
import { formatDateTime } from "@/lib/datetime";
import { PAGE_PARAM, pageHref, parsePage } from "@/lib/pagination";
import { getEventBySlug } from "@/modules/events/queries";
import { listAlbums, listPosts, mediaViewer } from "@/modules/gallery/service";
import { uploadAction } from "./actions";

export const metadata: Metadata = { title: "Anı Duvarı" };

export default function GalleryPage({ params, searchParams }: PageProps<"/etkinlik/[slug]/galeri">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const event = await getEventBySlug(slug);
  if (!event || event.status === "DRAFT") notFound();
  const viewer = await mediaViewer(event.id);
  const albumId = typeof query.album === "string" ? query.album : undefined;
  const day = typeof query.gun === "string" ? query.gun : undefined;
  const [albums, { posts, total, page, pages }] = await Promise.all([
    listAlbums(event.id),
    listPosts(event.id, viewer, { albumId, day, page: parsePage(query[PAGE_PARAM]) }),
  ]);
  const path = `/etkinlik/${slug}/galeri`;
  const canPost = viewer.actor ? can(viewer.actor, "gallery.post") : false;

  return (
    <>
      <RoomPageHead zone="gallery" title="Anı Duvarı" lead="Galeri: etkinlikten fotoğraflar ve videolar.">
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/etkinlik/${slug}`} className="text-sm font-bold underline-offset-4 hover:underline">
            ← {event.name}
          </Link>
          <Link href={`/etkinlik/${slug}/duvar`} className="gj-dugme-cizgi text-sm">
            Canlı duvar (tam ekran) →
          </Link>
        </div>
      </RoomPageHead>

      <form method="get" className="gj-kart flex flex-wrap items-end gap-3 p-4" role="search">
        <div className="flex flex-col gap-1">
          <label htmlFor="album" className="text-sm font-bold">
            Albüm
          </label>
          <select id="album" name="album" defaultValue={albumId ?? ""} className="gj-girdi">
            <option value="">Tümü</option>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a._count.posts})
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="gun" className="text-sm font-bold">
            Gün
          </label>
          <input id="gun" name="gun" type="date" defaultValue={day ?? ""} className="gj-girdi" />
        </div>
        <button type="submit" className="gj-dugme-cizgi text-sm">
          Filtrele
        </button>
      </form>

      {canPost && (
        <details className="gj-kart p-4">
          <summary className="cursor-pointer text-sm font-bold">Fotoğraf ya da video paylaş</summary>
          <ActionForm action={uploadAction.bind(null, event.id)} className="mt-3 grid gap-3 sm:grid-cols-2" resetOnSuccess>
            <FileField name="file" label="Dosya" accept="image/png,image/jpeg,image/webp,video/mp4" hint="Görsel en fazla 5 MB, MP4 video en fazla 25 MB." />
            <Field name="caption" label="Açıklama" />
            <Select
              name="visibility"
              label="Kim görsün?"
              options={[
                { value: "EVENT", label: "Yalnızca etkinlik üyeleri" },
                { value: "PUBLIC", label: "Herkes (arşiv ve canlı duvar dahil)" },
              ]}
            />
            <Select name="albumId" label="Albüm" options={[{ value: "", label: "Albümsüz" }, ...albums.map((a) => ({ value: a.id, label: a.name }))]} />
            <div className="sm:col-span-2">
              <SubmitButton pendingText="Yükleniyor…">Paylaş</SubmitButton>
            </div>
          </ActionForm>
        </details>
      )}

      {total === 0 ? (
        <p className="text-sm text-zinc-500">Gösterilecek paylaşım yok.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
          {posts.map((p) => (
            <li key={p.id}>
              <Link href={`/etkinlik/${slug}/galeri/${p.id}`} className="oda-polaroid">
                {p.kind === "IMAGE" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- erişim kontrollü adres, küçük WebP kopya
                  <img src={`/api/galeri/${p.id}/kucuk`} alt={p.caption || `${p.author.name} paylaşımı`} loading="lazy" className="aspect-square w-full rounded-sm object-cover" />
                ) : (
                  <div className="flex aspect-square items-center justify-center rounded-sm bg-zinc-950 text-sm font-bold text-white">▶ Video</div>
                )}
                <div className="px-1 pt-2 text-xs">
                  <p className="line-clamp-1 text-sm font-bold">{p.caption || "—"}</p>
                  <p className="oda-polaroid-alt">
                    {p.author.name} · ♥ {p._count.likes} · 💬 {p._count.comments}
                    {p.status === "HIDDEN" ? " · gizli" : ""}
                  </p>
                  <p className="oda-polaroid-alt">{formatDateTime(p.createdAt)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pages={pages} prevHref={pageHref(path, query, page - 1)} nextHref={pageHref(path, query, page + 1)} label="Galeri sayfaları" />
    </>
  );
}
