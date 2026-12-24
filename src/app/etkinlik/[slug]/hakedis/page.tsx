import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { getRoleView } from "@/modules/accounts/role-view";
import { formatDateTime } from "@/lib/datetime";
import { loadEventMember } from "@/modules/trainings/guard";
import { formatMinutes, formatMoney, PAYOUT_STATUS_LABELS, STAFF_ROLE_LABELS } from "@/modules/payouts/rules";
import { listPayouts, payoutReport } from "@/modules/payouts/service";

export const metadata: Metadata = { title: "Hakedişlerim" };

export default function MyPayoutsPage({ params }: PageProps<"/etkinlik/[slug]/hakedis">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, actor, allowed } = await loadEventMember(slug, "payouts.view.own");
  if (!allowed) return <p className="text-sm">Bu sayfa yalnızca eğitmenler içindir.</p>;
  const view = await getRoleView();

  // Sorgu kullanıcıya göre filtrelenir: burada yalnızca kendi hakedişleriniz okunur.
  const rows = (await listPayouts(actor)).filter((r) => r.userId === actor.userId);
  const mine = payoutReport(rows).people[0];

  return (
    <>
      <RoomPageHead zone="desks" name={view.panelTitle ?? undefined} title="Hakedişlerim" lead={`${event.name}: eğitmenlik süren ve ödemelerin.`}>
        <Link href="/panel" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← Panel
        </Link>
      </RoomPageHead>

      {mine && (
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <div className="gj-kart p-4">
            <dt className="text-xs font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Onaylı süre</dt>
            <dd className="mt-1 text-xl font-extrabold">{formatMinutes(mine.minutes)}</dd>
          </div>
          <div className="gj-kart p-4">
            <dt className="text-xs font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Hakediş</dt>
            <dd className="mt-1 text-xl font-extrabold tabular-nums">{formatMoney(mine.approved)}</dd>
          </div>
          <div className="gj-kart p-4">
            <dt className="text-xs font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Ödenen</dt>
            <dd className="mt-1 text-xl font-extrabold tabular-nums">{formatMoney(mine.paid)}</dd>
          </div>
        </dl>
      )}

      {rows.length === 0 ? (
        <p className="gj-kart px-5 py-4 text-sm text-zinc-600 dark:text-zinc-400">Henüz hakedişiniz yok. Oturum bittikten sonra organizatör süreyi girip onaylar.</p>
      ) : (
        <ul className="gj-kart flex flex-col divide-y-2 divide-[var(--oda-kenar)] overflow-hidden">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-bold">{r.session.title}</span>
                <span className="gj-cip">{PAYOUT_STATUS_LABELS[r.status]}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-400">
                {formatDateTime(r.session.startsAt)} · {STAFF_ROLE_LABELS[r.role]} · {formatMinutes(r.minutes)}
                {r.status !== "PENDING" && (
                  <>
                    {" "}× {formatMoney(r.hourlyRateNumber)}/sa = <strong>{formatMoney(r.total)}</strong>
                  </>
                )}
              </p>
              {r.adjustments.map((a) => (
                <p key={a.id} className="text-xs text-zinc-500">
                  Düzeltme {formatMoney(Number(a.amountDelta))}: {a.reason}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
