import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { loadEvaluation } from "@/modules/applications/evaluation";
import { CATEGORY_LABELS, DECISION_LABELS } from "@/modules/applications/labels";
import { planSelection } from "@/modules/applications/selection";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, Section } from "../../ui";
import { applyResultsAction } from "../basvurular/actions";

export default function SelectionPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/secim">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, canDo } = await loadManagedEvent(slug);
  if (!canDo("applications.view")) return <NoAccess />;

  const { rows, settings } = await loadEvaluation(event.id);
  const quotas = {
    PROGRAMMER: { main: settings.programmerQuota, reserve: settings.reserveCount },
    DESIGNER: { main: settings.designerQuota, reserve: settings.reserveCount },
  };
  const plan = planSelection(rows.map((r) => ({ ...r.score, status: r.application.status })), quotas);
  const planById = new Map(plan.map((p) => [p.applicationId, p]));
  const pending = plan.length;

  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Puan sıralaması ve seçim"
        description="Her kategori kendi içinde sıralanır. Eşitlikte önce motivasyon puanına, sonra başvuru zamanına bakılır. Kabul edilen adaylara süreli katılım daveti gider; süresi dolan ya da reddedilen davetin yerine sıradaki yedek otomatik çağrılır."
      >
        {canDo("applications.review") && pending > 0 && (
          <ActionForm action={applyResultsAction.bind(null, event.id)}>
            <p className="text-sm">
              Karar bekleyen {pending} başvuru için plan hazır. Uyguladığınızda adaylara sonuç e-postası gider.
            </p>
            <SubmitButton pendingText="Uygulanıyor…" confirm={`${pending} başvurunun sonucu kesinleşir ve adaylara sonuç e-postası gider. Bu işlem geri alınamaz.`}>
              Sıralamaya göre sonuçları uygula
            </SubmitButton>
          </ActionForm>
        )}
        {pending === 0 && <p className="text-sm text-zinc-500">Karar bekleyen, puanlanmış başvuru yok.</p>}
      </Section>

      {(["PROGRAMMER", "DESIGNER"] as const).map((category) => {
        const list = rows
          .filter((r) => r.application.category === category)
          .sort((a, b) => (b.score.reviewCount > 0 ? 1 : 0) - (a.score.reviewCount > 0 ? 1 : 0) || b.score.total - a.score.total);
        const occupied = list.filter((r) => ["ACCEPTED", "CONFIRMED"].includes(r.application.status)).length;
        return (
          <Section
            key={category}
            title={`${CATEGORY_LABELS[category]} (${occupied}/${quotas[category].main} kontenjan dolu)`}
          >
            <div className="overflow-x-auto" tabIndex={0}>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-zinc-500">
                  <tr>
                    <th className="py-1 pr-3">#</th>
                    <th className="py-1 pr-3">Ad</th>
                    <th className="py-1 pr-3">Puan</th>
                    <th className="py-1 pr-3">Durum</th>
                    <th className="py-1 pr-3">Plan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--oda-kenar)]">
                  {list.map((r, i) => {
                    const p = planById.get(r.application.id);
                    return (
                      <tr key={r.application.id}>
                        <td className="py-1 pr-3 text-zinc-500">{r.score.reviewCount > 0 ? i + 1 : "—"}</td>
                        <td className="py-1 pr-3">
                          <Link href={`/yonetim/etkinlikler/${slug}/basvurular/${r.application.id}`} className="hover:underline">
                            {r.application.fullName}
                          </Link>
                          {r.score.needsDiscussion && <span className="ml-1 rounded-full bg-red-100 px-1 text-xs text-red-800 font-bold">tartışılacak</span>}
                        </td>
                        <td className="py-1 pr-3 tabular-nums">{r.score.reviewCount > 0 ? r.score.total.toFixed(1) : "puanlanmadı"}</td>
                        <td className="py-1 pr-3">
                          {APPLICATION_STATUS_LABELS[r.application.status]}
                          {r.application.status === "RESERVE" && r.application.selectionRank ? ` (${r.application.selectionRank}.)` : ""}
                          {r.application.status === "ACCEPTED" && r.application.inviteExpiresAt && (
                            <span className="block text-xs text-zinc-500">Son: {formatDateTime(r.application.inviteExpiresAt)}</span>
                          )}
                        </td>
                        <td className="py-1 pr-3">{p ? DECISION_LABELS[p.decision] : ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
        );
      })}
    </div>
  );
}
