import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { loadManagedEvent } from "@/modules/events/guard";
import { hiddenPosts, listAlbums, moderationQueue } from "@/modules/gallery/service";
import { Loading, NoAccess, Section } from "../../ui";
import { albumAction, moderateAction } from "./actions";

export default function GalleryAdminPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/galeri">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, canDo } = await loadManagedEvent(slug);
  if (!canDo("gallery.moderate")) return <NoAccess />;
  const [queue, hidden, albums] = await Promise.all([moderationQueue(event.id), hiddenPosts(event.id), listAlbums(event.id)]);

  return (
    <div className="flex flex-col gap-6">
      <Section title={`Moderasyon kuyruğu (${queue.length})`} description="Kullanıcıların uygunsuz diye bildirdiği paylaşımlar. Gizlenen paylaşımı yalnızca organizatör ve paylaşan görür.">
        {queue.length === 0 ? (
          <p className="text-sm text-zinc-500">Bekleyen bildirim yok.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--oda-kenar)]">
            {queue.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-4 py-3 text-sm">
                <Link href={`/etkinlik/${slug}/galeri/${r.post.id}`} className="shrink-0" aria-label={`Paylaşımı aç: ${r.post.caption || r.post.author.name}`}>
                  {r.post.kind === "IMAGE" ? (
                    // eslint-disable-next-line @next/next/no-img-element -- erişim kontrollü adres
                    <img src={`/api/galeri/${r.post.id}/kucuk`} alt="" className="h-20 w-20 rounded object-cover" />
                  ) : (
                    <span className="flex h-20 w-20 items-center justify-center rounded bg-zinc-900 text-white">▶</span>
                  )}
                </Link>
                <div className="flex flex-1 flex-col gap-1">
                  <p>
                    <span className="font-medium">{r.reporter.name}</span> bildirdi ({formatDateTime(r.createdAt)}): “{r.reason}”
                  </p>
                  <p className="text-xs text-zinc-500">
                    Paylaşan: {r.post.author.name} · {r.post.caption || "açıklama yok"}
                  </p>
                  <ActionForm action={moderateAction.bind(null, event.id, r.post.id)} className="flex flex-wrap items-end gap-2">
                    <Field name="reason" label="Not (isteğe bağlı)" />
                    <SubmitButton name="decision" value="hide" variant="secondary">
                      Gizle
                    </SubmitButton>
                    <SubmitButton name="decision" value="delete" variant="danger" confirm="Gönderi ve fotoğrafı galeriden silinir.">
                      Sil
                    </SubmitButton>
                    <SubmitButton name="decision" value="keep" variant="secondary">
                      Uygun, kalsın
                    </SubmitButton>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Gizlenen paylaşımlar (${hidden.length})`}>
        {hidden.length === 0 ? (
          <p className="text-sm text-zinc-500">Gizlenen paylaşım yok.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {hidden.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3">
                <Link href={`/etkinlik/${slug}/galeri/${p.id}`} className="underline">
                  {p.caption || "Açıklamasız paylaşım"}
                </Link>
                <span className="text-xs text-zinc-500">
                  {p.author.name} · {p.hiddenReason}
                </span>
                <ActionForm action={moderateAction.bind(null, event.id, p.id)}>
                  <SubmitButton name="decision" value="restore" variant="secondary">
                    Geri getir
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Albümler">
        <ul className="flex flex-wrap gap-2 text-sm">
          {albums.map((a) => (
            <li key={a.id} className="rounded-full border border-zinc-200 px-3 py-1 dark:border-zinc-800">
              {a.name} ({a._count.posts})
            </li>
          ))}
        </ul>
        <ActionForm action={albumAction.bind(null, event.id)} className="flex flex-wrap items-end gap-2" resetOnSuccess>
          <Field name="name" label="Yeni albüm" />
          <SubmitButton variant="secondary">Oluştur</SubmitButton>
        </ActionForm>
        <Link href={`/etkinlik/${slug}/galeri`} className="text-sm underline">
          Galeriye git →
        </Link>
      </Section>
    </div>
  );
}
