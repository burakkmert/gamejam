import { Suspense } from "react";
import { loadManagedEvent } from "@/modules/events/guard";
import { ATTENDANCE_RISK_LABELS, type AttendanceRiskLevel } from "@/modules/trainings/rules";
import { attendanceOverview } from "@/modules/trainings/service";
import { Loading, NoAccess, Section } from "../../ui";

export default function AttendanceOverviewPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/devam">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, allowed } = await loadManagedEvent(slug);
  if (!allowed) return <NoAccess />;
  const { threshold, rows, sessions, upcoming } = await attendanceOverview(event.id);
  const below = rows.filter((r) => !r.summary.meetsThreshold);
  const held = sessions.filter((s) => s.endsAt <= new Date()).length;

  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Devam durumu"
        description={`Eşik %${Math.round(threshold * 100)} (Ayarlar sekmesinden değiştirilir). Biten oturum: ${held}/${sessions.length}. "Var" ve "geç" katılım sayılır, mazeretli oturumlar hesaba katılmaz. "Gerekli": eşiğe ulaşmak için kalan ${upcoming} oturumdan en az kaçına katılması gerektiği. Eşiğin altına düşen ya da artık ulaşamayacak katılımcıya otomatik uyarı gider.`}
      >
        <div className="overflow-x-auto" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="py-1 pr-3">Katılımcı</th>
                <th className="py-1 pr-3">Katıldığı</th>
                <th className="py-1 pr-3">Mazeretli</th>
                <th className="py-1 pr-3">Oran</th>
                <th className="py-1 pr-3">Gerekli</th>
                <th className="py-1 pr-3">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--oda-kenar)]">
              {rows.map((r) => (
                <tr key={r.user.id}>
                  <td className="py-1 pr-3">{r.user.name}</td>
                  <td className="py-1 pr-3">{r.summary.attended}/{r.summary.held}</td>
                  <td className="py-1 pr-3">{r.summary.excused}</td>
                  <td className="py-1 pr-3 tabular-nums">%{Math.round(r.summary.rate * 100)}</td>
                  <td className="py-1 pr-3 tabular-nums">{r.risk.minNeeded === null || r.risk.upcoming === 0 ? "—" : `${r.risk.minNeeded}/${r.risk.upcoming}`}</td>
                  <td className="py-1 pr-3">
                    <RiskBadge level={r.risk.level} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <p className="text-sm text-zinc-500">Bu etkinlikte henüz katılımcı yok.</p>}
      </Section>

      <Section title={`Koşulu karşılamayanlar (${below.length})`} description="Sertifika kararında bu liste kullanılır.">
        {below.length === 0 ? (
          <p className="text-sm text-zinc-500">Herkes devam koşulunu karşılıyor.</p>
        ) : (
          <ul className="list-disc pl-5 text-sm">
            {below.map((r) => (
              <li key={r.user.id}>
                {r.user.name} ({r.user.email}) — %{Math.round(r.summary.rate * 100)}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

const RISK_TONES: Record<AttendanceRiskLevel, string> = {
  ok: "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200",
  near: "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  below: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-200",
  lost: "bg-red-700 text-white dark:bg-red-500/80",
};

function RiskBadge({ level }: { level: AttendanceRiskLevel }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${RISK_TONES[level]}`}>{ATTENDANCE_RISK_LABELS[level]}</span>;
}
