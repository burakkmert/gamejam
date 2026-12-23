import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatDateTime } from "@/lib/datetime";
import { loadEventMember } from "@/modules/trainings/guard";
import { formatMinutes, formatMoney, PAYOUT_STATUS_LABELS, STAFF_ROLE_LABELS } from "@/modules/payouts/rules";
import { listPayouts, payoutReport } from "@/modules/payouts/service";

export const metadata: Metadata = { title: "Hakedişlerim" };

export default function MyPayoutsPage({ params }: PageProps<"/etkinlik/[slug]/hakedis">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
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

  // Sorgu kullanıcıya göre filtrelenir: burada yalnızca kendi hakedişleriniz okunur.
  const rows = (await listPayouts(actor)).filter((r) => r.userId === actor.userId);
  const mine = payoutReport(rows).people[0];

  return (
    <>
      <div>
        <Link href="/panel" className="text-sm text-zinc-500 hover:underline">
          ← Panel
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Hakedişlerim</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{event.name}</p>
      </div>

      {mine && (
        <dl className="grid grid-cols-3 gap-3 text-sm">
          <div className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <dt className="text-xs text-zinc-500">Onaylı süre</dt>
            <dd className="text-lg font-medium">{formatMinutes(mine.minutes)}</dd>
          </div>
          <div className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <dt className="text-xs text-zinc-500">Hakediş</dt>
            <dd className="text-lg font-medium tabular-nums">{formatMoney(mine.approved)}</dd>
          </div>
          <div className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <dt className="text-xs text-zinc-500">Ödenen</dt>
            <dd className="text-lg font-medium tabular-nums">{formatMoney(mine.paid)}</dd>
          </div>
        </dl>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Henüz hakedişiniz yok. Oturum bittikten sonra organizatör süreyi girip onaylar.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{r.session.title}</span>
                <span className="text-xs">{PAYOUT_STATUS_LABELS[r.status]}</span>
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
