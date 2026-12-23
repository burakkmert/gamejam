import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Field, FileField, Select, SubmitButton } from "@/components/form";
import { Pager } from "@/components/pager";
import { can } from "@/lib/authz/permissions";
import { formatDateTime } from "@/lib/datetime";
import { PAGE_PARAM, pageHref, parsePage } from "@/lib/pagination";
import { getEventBySlug } from "@/modules/events/queries";
import { listAlbums, listPosts, mediaViewer } from "@/modules/gallery/service";
import { uploadAction } from "./actions";

export const metadata: Metadata = { title: "Galeri" };

export default function GalleryPage({ params, searchParams }: PageProps<"/etkinlik/[slug]/galeri">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/etkinlik/${slug}`} className="text-sm text-zinc-500 hover:underline">
            ← {event.name}
          </Link>
          <h1 className="mt-2 text-2xl font-semibold">Galeri</h1>
        </div>
        <Link href={`/etkinlik/${slug}/duvar`} className="text-sm underline">
          Canlı duvar (tam ekran) →
        </Link>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3" role="search">
        <div className="flex flex-col gap-1">
          <label htmlFor="album" className="text-sm font-medium">
            Albüm
          </label>
          <select id="album" name="album" defaultValue={albumId ?? ""} className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
            <option value="">Tümü</option>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a._count.posts})
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="gun" className="text-sm font-medium">
            Gün
          </label>
          <input id="gun" name="gun" type="date" defaultValue={day ?? ""} className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
        </div>
        <button type="submit" className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
          Filtrele
        </button>
      </form>

      {canPost && (
        <details className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <summary className="cursor-pointer text-sm font-medium">Fotoğraf ya da video paylaş</summary>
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
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {posts.map((p) => (
            <li key={p.id} className="overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-800">
              <Link href={`/etkinlik/${slug}/galeri/${p.id}`} className="block">
                {p.kind === "IMAGE" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- erişim kontrollü adres, küçük WebP kopya
                  <img src={`/api/galeri/${p.id}/kucuk`} alt={p.caption || `${p.author.name} paylaşımı`} loading="lazy" className="aspect-square w-full object-cover" />
                ) : (
                  <div className="flex aspect-square items-center justify-center bg-zinc-900 text-sm text-white">▶ Video</div>
                )}
                <div className="p-2 text-xs">
                  <p className="line-clamp-1">{p.caption || "—"}</p>
                  <p className="text-zinc-500">
                    {p.author.name} · ♥ {p._count.likes} · 💬 {p._count.comments}
                    {p.status === "HIDDEN" ? " · gizli" : ""}
                  </p>
                  <p className="text-zinc-500">{formatDateTime(p.createdAt)}</p>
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
