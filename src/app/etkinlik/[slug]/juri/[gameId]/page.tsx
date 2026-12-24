import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Field, SubmitButton, TextArea } from "@/components/form";
import { AdminHead } from "@/app/yonetim/etkinlikler/ui";
import { GamePlayer } from "@/components/game-player";
import { formatDateTime } from "@/lib/datetime";
import { NotFoundError } from "@/lib/errors";
import { loadEvaluation } from "@/modules/jury/service";
import { loadEventMember } from "@/modules/trainings/guard";
import { saveEvaluationAction } from "./actions";

export const metadata: Metadata = { title: "Oyun değerlendirme" };

export default function EvaluatePage({ params }: PageProps<"/etkinlik/[slug]/juri/[gameId]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 sm:px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string; gameId: string }> }) {
  const { slug, gameId } = await params;
  const { event, actor, allowed } = await loadEventMember(slug, "jury.evaluate");
  if (!allowed) notFound();
  // Atanmamış oyun için 404: jüri yalnızca atandığı oyunları görür.
  const { game, final, criteria, evaluation, state } = await loadEvaluation(actor, gameId).catch((err: unknown) => {
    if (err instanceof NotFoundError) notFound();
    throw err;
  });
  const submitted = evaluation?.status === "SUBMITTED";
  const scoreOf = (criterionId: string) => evaluation?.scores.find((s) => s.criterionId === criterionId)?.score ?? "";

  return (
    <>
      <AdminHead
        back={{ href: `/etkinlik/${slug}/juri`, label: "Atanan oyunlar" }}
        title={game.title}
        lead={`${game.team.name} · ${final ? `Sürüm ${final.number} (${formatDateTime(final.createdAt)})` : "Sürüm yok"}`}
      />

      {final?.kind === "HTML5" ? (
        <div className="gj-kart overflow-hidden p-2">
          <GamePlayer versionId={final.id} entryPath={final.entryPath ?? "index.html"} title={game.title} />
        </div>
      ) : final?.linkUrl ? (
        <a href={final.linkUrl} target="_blank" rel="noopener noreferrer nofollow" className="gj-dugme-cizgi w-fit text-sm">
          Oyunu indir / oyna
        </a>
      ) : null}

      <section className="gj-kart flex flex-col gap-2 p-4 text-sm sm:p-5">
        <p className="whitespace-pre-line">{game.description}</p>
        {game.howToPlay && <p className="whitespace-pre-line text-zinc-600 dark:text-zinc-400">Nasıl oynanır: {game.howToPlay}</p>}
        {game.githubUrl && (
          <a href={game.githubUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">
            Kaynak kodu
          </a>
        )}
      </section>

      <section className="gj-kart flex flex-col gap-3 p-5">
        <h2 className="text-lg font-extrabold">Puanlarınız</h2>
        {submitted && (
          <p className="rounded-2xl border-2 border-sky-300 bg-sky-50 px-4 py-2.5 text-sm text-sky-900">
            {evaluation?.submittedAt ? formatDateTime(evaluation.submittedAt) : ""} tarihinde onayladınız. Onaylanan değerlendirme değiştirilemez.
          </p>
        )}
        {!state.open && <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{state.message}</p>}
        {criteria.length === 0 ? (
          <p className="text-sm text-zinc-500">Organizatör henüz kriterleri belirlemedi.</p>
        ) : (
          <ActionForm action={saveEvaluationAction.bind(null, event.id, game.id)}>
            {criteria.map((c) => (
              <Field
                key={c.id}
                name={`score_${c.id}`}
                label={`${c.name} (${c.minScore}–${c.maxScore}, ağırlık %${c.weight})`}
                type="number"
                min={c.minScore}
                max={c.maxScore}
                defaultValue={scoreOf(c.id)}
                hint={c.description || undefined}
                disabled={submitted || !state.open}
              />
            ))}
            <TextArea name="comment" label="Yazılı geri bildirim" rows={4} defaultValue={evaluation?.comment ?? ""} disabled={submitted || !state.open} />
            {!submitted && state.open && (
              <div className="flex flex-wrap gap-3">
                <SubmitButton name="intent" value="draft" variant="secondary" pendingText="Kaydediliyor…">
                  Taslak kaydet
                </SubmitButton>
                <SubmitButton name="intent" value="submit" pendingText="Onaylanıyor…" confirm="Puanlarınız ve geri bildiriminiz kesinleşir; onaydan sonra değiştirilemez.">
                  Onayla (değiştirilemez)
                </SubmitButton>
              </div>
            )}
          </ActionForm>
        )}
      </section>
    </>
  );
}
