import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Field, FileField, Select, SubmitButton, TextArea } from "@/components/form";
import { GamePlayer } from "@/components/game-player";
import { RoomPageHead } from "@/components/room/page-head";
import { getRoleView } from "@/modules/accounts/role-view";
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
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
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
  const view = await getRoleView();
  const versions = game?.versions ?? [];
  const final = game ? effectiveFinalVersion(game.finalVersionId, versions) : null;
  const previewId = typeof query.surum === "string" ? query.surum : (final?.id ?? versions[0]?.id);
  const preview = versions.find((v) => v.id === previewId && v.kind === "HTML5");
  const roleOf = (userId: string) => game?.credits.find((c) => c.userId === userId)?.role ?? "";
  const base = `/etkinlik/${slug}/takim/${team.id}/oyun`;

  return (
    <>
      <RoomPageHead
        zone="desks"
        name={view.studentNav ? "Oyununu Teslim Et" : "Takım çalışma alanı"}
        title="Oyun teslimi"
        lead={
          <>
            {event.name} · Son teslim: {timing.deadline ? formatDateTime(timing.deadline) : "—"}
            {game ? ` · Durum: ${GAME_STATUS_LABELS[game.status]}` : ""}
            {game?.status === "PUBLISHED" && (
              <>
                {" · "}
                <Link href={`/oyunlar/${game.slug}`} className="font-bold underline">
                  Oyun sayfası
                </Link>
              </>
            )}
          </>
        }
      >
        <Link href={`/etkinlik/${slug}/takim/${team.id}`} className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← {team.name}
        </Link>
      </RoomPageHead>

      {!submission.open && (
        <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{submission.message}</p>
      )}
      {game && game.status !== "DRAFT" && (
        <p className="rounded-2xl border-2 border-sky-300 bg-sky-50 px-4 py-2.5 text-sm text-sky-900">
          Jüriye gidecek sürüm kesinleşti: Sürüm {final?.number}. Oyun ve sürümler kilitli.
        </p>
      )}

      {preview && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-extrabold">Önizleme: Sürüm {preview.number}</h2>
          <div className="oda-tv-cerceve">
            <GamePlayer versionId={preview.id} entryPath={preview.entryPath ?? "index.html"} title={game?.title ?? team.name} />
          </div>
        </section>
      )}

      <section className="gj-kart flex flex-col gap-3 p-5">
        <h2 className="text-xl font-extrabold">Sürüm geçmişi</h2>
        {versions.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz sürüm yok.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                <tr>
                  <th className="py-2 pr-3">Sürüm</th>
                  <th className="py-2 pr-3">Teslim zamanı</th>
                  <th className="py-2 pr-3">Yükleyen</th>
                  <th className="py-2 pr-3">İçerik</th>
                  <th className="py-2 pr-3">Not</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[var(--oda-kenar)]">
                {versions.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2 pr-3">
                      {v.number}
                      {final?.id === v.id && <span className="gj-cip ml-2 border-sky-300 bg-sky-50 text-sky-900">jüriye</span>}
                    </td>
                    <td className="py-2 pr-3">{formatDateTime(v.createdAt)}</td>
                    <td className="py-2 pr-3">{v.createdBy.name}</td>
                    <td className="py-2 pr-3">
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
                    <td className="py-2 pr-3">{v.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canSubmit && versions.length > 0 && (
          <ActionForm action={finalizeAction.bind(null, event.id, team.id)} className="flex flex-wrap items-end gap-3">
            <Select name="versionId" label="Jüriye gidecek sürüm" options={versions.map((v) => ({ value: v.id, label: `Sürüm ${v.number}` }))} />
            <SubmitButton pendingText="Kesinleştiriliyor…" confirm="Seçtiğiniz sürüm jüriye gider; oyun ve bütün sürümleri kilitlenir, sonra değiştirilemez.">
              Kesinleştir ve kilitle
            </SubmitButton>
          </ActionForm>
        )}
      </section>

      {canSubmit && game && (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="gj-kart flex flex-col gap-3 p-5">
            <h2 className="text-xl font-extrabold">HTML5 sürümü yükle</h2>
            <p className="text-xs text-zinc-500">Kökünde index.html olan zip (en fazla 25 MB). Her yükleme yeni bir sürüm oluşturur.</p>
            <ActionForm action={uploadHtml5Action.bind(null, event.id, team.id)} upload={{ islem: "oyun-surumu", args: [event.id, team.id] }} resetOnSuccess>
              <FileField name="zip" label="Oyun zip'i" accept=".zip,application/zip" />
              <Field name="note" label="Sürüm notu" />
              <SubmitButton pendingText="Yükleniyor…">Yükle</SubmitButton>
            </ActionForm>
          </section>
          <section className="gj-kart flex flex-col gap-3 p-5">
            <h2 className="text-xl font-extrabold">İndirme bağlantısıyla sürüm</h2>
            <p className="text-xs text-zinc-500">Masaüstü oyunlar için (ör. itch.io sayfası).</p>
            <ActionForm action={addLinkAction.bind(null, event.id, team.id)} resetOnSuccess>
              <Field name="linkUrl" label="Bağlantı" />
              <Field name="note" label="Sürüm notu" />
              <SubmitButton variant="secondary" pendingText="Ekleniyor…">Ekle</SubmitButton>
            </ActionForm>
          </section>
        </div>
      )}

      <section className="gj-kart flex flex-col gap-3 p-5">
        <h2 className="text-xl font-extrabold">Oyun bilgileri</h2>
        {game?.coverFileId && (
          // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
          <img src={fileUrl(game.coverFileId)} alt={`${game.title} kapak görseli`} className="max-h-48 w-fit rounded-2xl border-2 border-[var(--oda-kenar)]" />
        )}
        {game && game.screenshots.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {game.screenshots.map((s) => (
              // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
              <img key={s.id} src={fileUrl(s.fileId)} alt="Ekran görüntüsü" className="h-24 rounded-xl border-2 border-[var(--oda-kenar)]" />
            ))}
          </div>
        )}
        {canSubmit ? (
          <ActionForm action={saveGameAction.bind(null, event.id, team.id)} upload={{ islem: "oyun-bilgisi", args: [event.id, team.id] }} className="grid gap-3 sm:grid-cols-2">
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
              <legend className="mb-1 text-sm font-extrabold">Üyeler ve görevleri</legend>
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
              <dd className="font-bold">{game.title}</dd>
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
