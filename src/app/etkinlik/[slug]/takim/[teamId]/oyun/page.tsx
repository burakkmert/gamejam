import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Field, FileField, Select, SubmitButton, TextArea } from "@/components/form";
import { GamePlayer } from "@/components/game-player";
import { formatDateTime } from "@/lib/datetime";
import { NotFoundError } from "@/lib/errors";
import { fileUrl } from "@/lib/storage/files";
import { effectiveFinalVersion, GAME_STATUS_LABELS } from "@/modules/games/rules";
import { loadTeamGame } from "@/modules/games/service";
import { loadEventMember } from "@/modules/trainings/guard";
import { addLinkAction, finalizeAction, saveGameAction, uploadHtml5Action } from "./actions";

export const metadata: Metadata = { title: "Oyun teslimi" };

export default function GameSubmissionPage({ params, searchParams }: PageProps<"/etkinlik/[slug]/takim/[teamId]/oyun">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const sizeText = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; teamId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug, teamId }, query] = await Promise.all([params, searchParams]);
  const { event, actor } = await loadEventMember(slug, "event.view");
  const data = await loadTeamGame(actor, teamId).catch((err: unknown) => {
    if (err instanceof NotFoundError) notFound();
    throw err;
  });
  const { team, game, canSubmit, timing, window: submission } = data;
  const versions = game?.versions ?? [];
  const final = game ? effectiveFinalVersion(game.finalVersionId, versions) : null;
  const previewId = typeof query.surum === "string" ? query.surum : (final?.id ?? versions[0]?.id);
  const preview = versions.find((v) => v.id === previewId && v.kind === "HTML5");
  const roleOf = (userId: string) => game?.credits.find((c) => c.userId === userId)?.role ?? "";
  const base = `/etkinlik/${slug}/takim/${team.id}/oyun`;

  return (
    <>
      <div>
        <Link href={`/etkinlik/${slug}/takim/${team.id}`} className="text-sm text-zinc-500 hover:underline">
          ← {team.name}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Oyun teslimi</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {event.name} · Son teslim: {timing.deadline ? formatDateTime(timing.deadline) : "—"}
          {game ? ` · Durum: ${GAME_STATUS_LABELS[game.status]}` : ""}
          {game?.status === "PUBLISHED" && (
            <>
              {" · "}
              <Link href={`/oyunlar/${game.slug}`} className="underline">
                Oyun sayfası
              </Link>
            </>
          )}
        </p>
      </div>

      {!submission.open && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{submission.message}</p>
      )}
      {game && game.status !== "DRAFT" && (
        <p className="rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-900">
          Jüriye gidecek sürüm kesinleşti: Sürüm {final?.number}. Oyun ve sürümler kilitli.
        </p>
      )}

      {preview && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Önizleme: Sürüm {preview.number}</h2>
          <GamePlayer versionId={preview.id} entryPath={preview.entryPath ?? "index.html"} title={game?.title ?? team.name} />
        </section>
      )}

      <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="text-lg font-medium">Sürüm geçmişi</h2>
        {versions.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz sürüm yok.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="py-1 pr-3">Sürüm</th>
                <th className="py-1 pr-3">Teslim zamanı</th>
                <th className="py-1 pr-3">Yükleyen</th>
                <th className="py-1 pr-3">İçerik</th>
                <th className="py-1 pr-3">Not</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {versions.map((v) => (
                <tr key={v.id}>
                  <td className="py-1 pr-3">
                    {v.number}
                    {final?.id === v.id && <span className="ml-1 rounded bg-sky-100 px-1.5 text-xs text-sky-900">jüriye</span>}
                  </td>
                  <td className="py-1 pr-3">{formatDateTime(v.createdAt)}</td>
                  <td className="py-1 pr-3">{v.createdBy.name}</td>
                  <td className="py-1 pr-3">
                    {v.kind === "HTML5" ? (
                      <Link href={`${base}?surum=${v.id}`} className="underline">
                        HTML5 · {v.fileCount} dosya · {sizeText(v.totalBytes)}
                      </Link>
                    ) : (
                      <a href={v.linkUrl ?? "#"} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                        Bağlantı
                      </a>
                    )}
                  </td>
                  <td className="py-1 pr-3">{v.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {canSubmit && versions.length > 0 && (
          <ActionForm action={finalizeAction.bind(null, event.id, team.id)} className="flex flex-wrap items-end gap-3">
            <Select name="versionId" label="Jüriye gidecek sürüm" options={versions.map((v) => ({ value: v.id, label: `Sürüm ${v.number}` }))} />
            <SubmitButton pendingText="Kesinleştiriliyor…">Kesinleştir ve kilitle</SubmitButton>
          </ActionForm>
        )}
      </section>

      {canSubmit && game && (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
            <h2 className="text-lg font-medium">HTML5 sürümü yükle</h2>
            <p className="text-xs text-zinc-500">Kökünde index.html olan zip (en fazla 25 MB). Her yükleme yeni bir sürüm oluşturur.</p>
            <ActionForm action={uploadHtml5Action.bind(null, event.id, team.id)} resetOnSuccess>
              <FileField name="zip" label="Oyun zip'i" accept=".zip,application/zip" />
              <Field name="note" label="Sürüm notu" />
              <SubmitButton pendingText="Yükleniyor…">Yükle</SubmitButton>
            </ActionForm>
          </section>
          <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
            <h2 className="text-lg font-medium">İndirme bağlantısıyla sürüm</h2>
            <p className="text-xs text-zinc-500">Masaüstü oyunlar için (ör. itch.io sayfası).</p>
            <ActionForm action={addLinkAction.bind(null, event.id, team.id)} resetOnSuccess>
              <Field name="linkUrl" label="Bağlantı" />
              <Field name="note" label="Sürüm notu" />
              <SubmitButton variant="secondary" pendingText="Ekleniyor…">Ekle</SubmitButton>
            </ActionForm>
          </section>
        </div>
      )}

      <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="text-lg font-medium">Oyun bilgileri</h2>
        {game?.coverFileId && (
          // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
          <img src={fileUrl(game.coverFileId)} alt={`${game.title} kapak görseli`} className="max-h-48 w-fit rounded-md" />
        )}
        {game && game.screenshots.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {game.screenshots.map((s) => (
              // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
              <img key={s.id} src={fileUrl(s.fileId)} alt="Ekran görüntüsü" className="h-24 rounded" />
            ))}
          </div>
        )}
        {canSubmit ? (
          <ActionForm action={saveGameAction.bind(null, event.id, team.id)} className="grid gap-3 sm:grid-cols-2">
            <Field name="title" label="Oyun adı" defaultValue={game?.title ?? ""} />
            <Field name="genre" label="Tür" defaultValue={game?.genre ?? ""} />
            <div className="sm:col-span-2">
              <TextArea name="description" label="Açıklama" rows={4} defaultValue={game?.description ?? ""} />
            </div>
            <Field name="engine" label="Motor" defaultValue={game?.engine ?? ""} hint="Godot, Unity, Phaser…" />
            <Field name="technologies" label="Teknolojiler" defaultValue={game?.technologies ?? ""} />
            <div className="sm:col-span-2">
              <TextArea name="howToPlay" label="Oynanış talimatları" rows={3} defaultValue={game?.howToPlay ?? ""} />
            </div>
            <Field name="videoUrl" label="Tanıtım videosu" defaultValue={game?.videoUrl ?? ""} />
            <Field name="githubUrl" label="GitHub deposu" defaultValue={game?.githubUrl ?? team.githubUrl ?? ""} />
            <Field name="downloadUrl" label="İndirme bağlantısı" defaultValue={game?.downloadUrl ?? ""} />
            <FileField name="cover" label="Kapak görseli" accept="image/png,image/jpeg,image/webp" />
            <FileField name="screenshot1" label="Ekran görüntüsü 1" accept="image/png,image/jpeg,image/webp" />
            <FileField name="screenshot2" label="Ekran görüntüsü 2" accept="image/png,image/jpeg,image/webp" />
            <FileField name="screenshot3" label="Ekran görüntüsü 3" accept="image/png,image/jpeg,image/webp" />
            <fieldset className="flex flex-col gap-2 sm:col-span-2">
              <legend className="mb-1 text-sm font-medium">Üyeler ve görevleri</legend>
              {team.members.map((m) => (
                <Field key={m.userId} name={`role_${m.userId}`} label={m.user.name} defaultValue={roleOf(m.userId)} hint="Ör. oynanış programlama, karakter çizimi" />
              ))}
            </fieldset>
            <div className="sm:col-span-2">
              <SubmitButton pendingText="Kaydediliyor…">{game ? "Bilgileri güncelle" : "Oyunu oluştur"}</SubmitButton>
            </div>
          </ActionForm>
        ) : game ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-zinc-500">Oyun</dt>
              <dd className="font-medium">{game.title}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Tür / motor</dt>
              <dd>{[game.genre, game.engine].filter(Boolean).join(" · ") || "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-zinc-500">Açıklama</dt>
              <dd className="whitespace-pre-line">{game.description}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-zinc-500">Takım henüz oyun bilgisi girmedi.</p>
        )}
      </section>
    </>
  );
}
