import { Suspense } from "react";
import { ActionForm, Checkbox, Field, Select, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { loadManagedEvent } from "@/modules/events/guard";
import { CRITERIA_SLOTS } from "@/modules/jury/rules";
import { computeResults, judgeableGames, juryMembers, listAssignments, missingEvaluations, resultsAt } from "@/modules/jury/service";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import {
  addAwardAction,
  assignAllAction,
  deleteAwardAction,
  juryAssignmentsAction,
  manualWinnerAction,
  saveCriteriaAction,
  tieBreakAction,
} from "./actions";

const AWARD_KINDS = { JURY_RANK: "Jüri sıralaması", PUBLIC_VOTE: "Halkın favorisi", MANUAL: "Organizatör seçimi" } as const;

export default function JuryAdminPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/juri">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, allowed, canDo } = await loadManagedEvent(slug);
  if (!allowed) return <NoAccess />;
  const editable = canDo("jury.manage");

  const [results, games, jurors, assignments, missing, announceAt, submittedCount] = await Promise.all([
    computeResults(event.id),
    judgeableGames(event.id),
    juryMembers(event.id),
    listAssignments(event.id),
    missingEvaluations(event.id),
    resultsAt(event.id),
    prisma.juryEvaluation.count({ where: { eventId: event.id, status: "SUBMITTED" } }),
  ]);
  const { criteria, ranking, voteRanking, winners, tieBreakCriterionId } = results;
  const criteriaLocked = submittedCount > 0;
  const totalWeight = criteria.reduce((s, c) => s + c.weight, 0);
  const gameOptions = [{ value: "", label: "Seçilmedi" }, ...games.map((g) => ({ value: g.id, label: `${g.title} (${g.team.name})` }))];

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Değerlendirme kriterleri"
        description={`Puan aralığı ve ağırlıklar etkinliğe özeldir. Ağırlıkların toplamı 100 olmalı (şu an ${totalWeight}). Boş satırlar dikkate alınmaz.`}
      >
        {criteriaLocked && (
          <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            Onaylanmış değerlendirme olduğu için kriterler kilitli.
          </p>
        )}
        <ActionForm action={saveCriteriaAction.bind(null, event.id)}>
          <div className="grid gap-2">
            {Array.from({ length: CRITERIA_SLOTS }, (_, i) => {
              const c = criteria[i];
              return (
                <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
                  <Field name={`name_${i}`} label={`Kriter ${i + 1}`} defaultValue={c?.name ?? ""} disabled={!editable || criteriaLocked} />
                  <Field name={`description_${i}`} label="Açıklama" defaultValue={c?.description ?? ""} disabled={!editable || criteriaLocked} />
                  <Field name={`min_${i}`} label="En düşük" type="number" defaultValue={c?.minScore ?? ""} disabled={!editable || criteriaLocked} />
                  <Field name={`max_${i}`} label="En yüksek" type="number" defaultValue={c?.maxScore ?? ""} disabled={!editable || criteriaLocked} />
                  <Field name={`weight_${i}`} label="Ağırlık" type="number" defaultValue={c?.weight ?? ""} disabled={!editable || criteriaLocked} />
                </div>
              );
            })}
          </div>
          {editable && !criteriaLocked && <SubmitButton pendingText="Kaydediliyor…">Kriterleri kaydet</SubmitButton>}
        </ActionForm>
        {criteria.length > 0 && (
          <ActionForm action={tieBreakAction.bind(null, event.id)} className="flex flex-wrap items-end gap-3">
            <Select
              name="criterionId"
              label="Eşitlikte önce bakılacak kriter (o da eşitse erken teslim eden öne geçer)"
              defaultValue={tieBreakCriterionId ?? ""}
              options={[{ value: "", label: "Yok (yalnızca teslim zamanı)" }, ...criteria.map((c) => ({ value: c.id, label: c.name }))]}
              disabled={!editable}
            />
            {editable && <SubmitButton variant="secondary">Kaydet</SubmitButton>}
          </ActionForm>
        )}
      </Section>

      <Section title="Jüri atamaları" description="Jüri yalnızca atandığı oyunları görür ve değerlendirir. Değerlendirilebilecek oyunlar: en az bir sürümü olanlar.">
        {jurors.length === 0 ? (
          <p className="text-sm text-zinc-500">Bu etkinlikte jüri rolü olan kimse yok (Roller sekmesinden atayın).</p>
        ) : games.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz teslim edilmiş oyun yok.</p>
        ) : (
          <>
            {editable && (
              <ActionForm action={assignAllAction.bind(null, event.id)}>
                <SubmitButton variant="secondary" pendingText="Atanıyor…">Bütün jürileri bütün oyunlara ata</SubmitButton>
              </ActionForm>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {jurors.map((j) => (
                <ActionForm key={j.id} action={juryAssignmentsAction.bind(null, event.id, j.id)} className="gj-kart flex flex-col gap-2 p-3">
                  <p className="text-sm font-medium">{j.name}</p>
                  {games.map((g) => (
                    <Checkbox
                      key={g.id}
                      name={`game_${g.id}`}
                      label={`${g.title} (${g.team.name})`}
                      defaultChecked={assignments.some((a) => a.juryUserId === j.id && a.gameId === g.id)}
                    />
                  ))}
                  {editable && <SubmitButton variant="secondary">Kaydet</SubmitButton>}
                </ActionForm>
              ))}
            </div>
          </>
        )}
      </Section>

      <Section title={`Eksik değerlendirmeler (${missing.length})`} description="Atanmış ama henüz onaylanmamış değerlendirmeler.">
        {missing.length === 0 ? (
          <p className="text-sm text-zinc-500">Eksik değerlendirme yok.</p>
        ) : (
          <ul className="list-disc pl-5 text-sm">
            {missing.map((m) => (
              <li key={m.id}>
                {m.juryUser.name} → {m.game.title} <span className="text-xs text-zinc-500">({m.status === "DRAFT" ? "taslak" : "başlanmadı"})</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Sonuç önizlemesi"
        description={`Sonuçlar ${announceAt ? formatDateTime(announceAt) : "takvimdeki Sonuçlar aşamasında"} açıklanır; o zamana kadar yalnızca organizatör görür. Puan: kriterler 0–100'e ölçeklenip ağırlıklı ortalaması alınır, jüriler arasında ortalanır.`}
      >
        {ranking.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz onaylanmış değerlendirme yok.</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1 pr-3">Sıra</th>
                  <th className="py-1 pr-3">Oyun</th>
                  <th className="py-1 pr-3">Puan</th>
                  <th className="py-1 pr-3">Jüri</th>
                  {criteria.map((c) => (
                    <th key={c.id} className="py-1 pr-3">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--oda-kenar)]">
                {ranking.map((r) => (
                  <tr key={r.gameId}>
                    <td className="py-1 pr-3">{r.rank}</td>
                    <td className="py-1 pr-3">
                      {r.title} <span className="text-xs text-zinc-500">({r.teamName})</span>
                    </td>
                    <td className="py-1 pr-3 font-medium tabular-nums">{r.score.toFixed(2)}</td>
                    <td className="py-1 pr-3">{r.evaluationCount}</td>
                    {criteria.map((c) => (
                      <td key={c.id} className="py-1 pr-3 tabular-nums">
                        {r.criterionAverages[c.id]?.toFixed(1)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="text-sm">
          <p className="font-medium">Halk oyları</p>
          <ul>
            {voteRanking.map((v) => (
              <li key={v.gameId}>
                {v.title}: {v.votes}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title="Ödül kategorileri">
        {winners.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz ödül kategorisi yok.</p>
        ) : (
          <ul className="flex flex-col gap-3 text-sm">
            {winners.map(({ award, winner }) => (
              <li key={award.id} className="flex flex-wrap items-end gap-3">
                <span>
                  <span className="font-medium">{award.name}</span> · {AWARD_KINDS[award.kind]}
                  {award.kind === "JURY_RANK" ? ` (${award.rank}.)` : ""} → {winner ? `${winner.title} (${winner.teamName})` : "—"}
                </span>
                {editable && award.kind === "MANUAL" && (
                  <ActionForm action={manualWinnerAction.bind(null, event.id, award.id)} className="flex items-end gap-2">
                    <Select name="gameId" label="Kazanan" options={gameOptions} defaultValue={award.gameId ?? ""} />
                    <SubmitButton variant="secondary">Kaydet</SubmitButton>
                  </ActionForm>
                )}
                {editable && (
                  <ActionForm action={deleteAwardAction.bind(null, event.id, award.id)}>
                    <SubmitButton variant="danger" confirm={`"${award.name}" ödülü silinir.`}>Sil</SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
        {editable && (
          <ActionForm action={addAwardAction.bind(null, event.id)} className="grid gap-3 sm:grid-cols-4" resetOnSuccess>
            <Field name="name" label="Ödül adı" />
            <Select name="kind" label="Tür" options={Object.entries(AWARD_KINDS).map(([value, label]) => ({ value, label }))} />
            <Field name="rank" label="Sıra (jüri sıralaması için)" type="number" min={1} max={20} />
            <div className="flex items-end">
              <SubmitButton pendingText="Ekleniyor…">Ekle</SubmitButton>
            </div>
          </ActionForm>
        )}
      </Section>
    </div>
  );
}
