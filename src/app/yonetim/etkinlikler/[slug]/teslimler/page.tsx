import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { loadManagedEvent } from "@/modules/events/guard";
import { GAME_STATUS_LABELS } from "@/modules/games/rules";
import { listSubmissions, submissionState } from "@/modules/games/service";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { publishGameAction } from "./actions";

export default function SubmissionsPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/teslimler">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, allowed, canDo } = await loadManagedEvent(slug);
  if (!allowed || !canDo("submissions.view")) return <NoAccess />;
  const canPublish = canDo("submissions.publish");
  const [rows, { timing, window: submission }] = await Promise.all([listSubmissions(event.id), submissionState(event.id)]);
  const missing = rows.filter((r) => r.versionCount === 0);

  return (
    <div className="flex flex-col gap-6">
      {!canPublish && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}
      <Section
        title="Teslimler"
        description={`Son teslim: ${timing.deadline ? formatDateTime(timing.deadline) : "—"} (${submission.open ? "teslim açık" : submission.message}). Kesinleştirmeyen takımlarda süre dolunca son sürüm jüriye gider.`}
      >
        {rows.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz takım yok.</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1 pr-3">Takım</th>
                  <th className="py-1 pr-3">Oyun</th>
                  <th className="py-1 pr-3">Sürüm</th>
                  <th className="py-1 pr-3">Son teslim</th>
                  <th className="py-1 pr-3">Jüriye giden</th>
                  <th className="py-1 pr-3">Durum</th>
                  <th className="py-1 pr-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--oda-kenar)]">
                {rows.map((r) => (
                  <tr key={r.team.id}>
                    <td className="py-1 pr-3">{r.team.name}</td>
                    <td className="py-1 pr-3">
                      {r.game ? (
                        <Link href={`/etkinlik/${slug}/takim/${r.team.id}/oyun`} className="underline">
                          {r.game.title}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-1 pr-3">{r.versionCount}</td>
                    <td className="py-1 pr-3">{r.lastSubmittedAt ? formatDateTime(r.lastSubmittedAt) : "—"}</td>
                    <td className="py-1 pr-3">
                      {r.final ? `Sürüm ${r.final.number}${r.game?.finalVersionId ? " (kesin)" : " (son)"}` : "—"}
                    </td>
                    <td className="py-1 pr-3">
                      {r.versionCount === 0 || !r.game ? (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800 font-bold">Teslim yok</span>
                      ) : (
                        GAME_STATUS_LABELS[r.game.status]
                      )}
                    </td>
                    <td className="py-1 pr-3">
                      {r.game?.status === "PUBLISHED" ? (
                        <Link href={`/oyunlar/${r.game.slug}`} className="underline">
                          Oyun sayfası
                        </Link>
                      ) : (
                        canPublish &&
                        r.game &&
                        r.versionCount > 0 && (
                          <ActionForm action={publishGameAction.bind(null, event.id, r.game.id)}>
                            <SubmitButton variant="secondary" pendingText="Yayınlanıyor…">
                              Yayınla
                            </SubmitButton>
                          </ActionForm>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
      <Section title={`Teslim etmeyen takımlar (${missing.length})`}>
        {missing.length === 0 ? (
          <p className="text-sm text-zinc-500">Bütün takımlar en az bir sürüm yükledi.</p>
        ) : (
          <ul className="list-disc pl-5 text-sm">
            {missing.map((r) => (
              <li key={r.team.id}>{r.team.name}</li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
