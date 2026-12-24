import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { loadManagedEvent } from "@/modules/events/guard";
import { formatMinutes, formatMoney, PAYOUT_STATUS_LABELS, STAFF_ROLE_LABELS } from "@/modules/payouts/rules";
import { listPayouts, listRateCards, payoutReport } from "@/modules/payouts/service";
import { listSessions, listStaffCandidates } from "@/modules/trainings/service";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { addRateCardAction, adjustmentAction, approveSessionAction, markPaidAction, recordMinutesAction } from "./actions";
import { PrintButton } from "./print-button";

const STATUS_STYLES = {
  PENDING: "bg-amber-100 text-amber-900",
  APPROVED: "bg-sky-100 text-sky-900",
  PAID: "bg-emerald-100 text-emerald-900",
} as const;

export default function PayoutsPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/hakedis">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, actor, canDo } = await loadManagedEvent(slug);
  if (!canDo("reports.view")) return <NoAccess />;
  const editable = canDo("payouts.manage");

  const [cards, sessions, staff, payouts] = await Promise.all([
    listRateCards(event.id),
    listSessions(event.id),
    listStaffCandidates(event.id),
    listPayouts(actor),
  ]);
  const report = payoutReport(payouts);
  const now = new Date();
  const ended = sessions.filter((s) => s.endsAt <= now && s.staff.length > 0);

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Ödeme raporu"
        description="Yalnızca onaylanmış hakedişler tutara girer. Düzeltmeler toplamlara eklenmiştir."
      >
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <a
            href={`/yonetim/etkinlikler/${slug}/hakedis/disa-aktar`}
            className="gj-dugme-cizgi text-sm"
          >
            CSV indir
          </a>
          <PrintButton />
        </div>
        <div className="overflow-x-auto" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="py-1 pr-3">Eğitmen</th>
                <th className="py-1 pr-3">Onaylı süre</th>
                <th className="py-1 pr-3">Onay bekleyen</th>
                <th className="py-1 pr-3">Hakediş</th>
                <th className="py-1 pr-3">Ödenen</th>
                <th className="py-1 pr-3">Kalan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--oda-kenar)]">
              {report.people.map((p) => (
                <tr key={p.userId}>
                  <td className="py-1 pr-3">{p.name}</td>
                  <td className="py-1 pr-3">{formatMinutes(p.minutes)}</td>
                  <td className="py-1 pr-3">{p.pendingMinutes ? formatMinutes(p.pendingMinutes) : "—"}</td>
                  <td className="py-1 pr-3 tabular-nums">{formatMoney(p.approved)}</td>
                  <td className="py-1 pr-3 tabular-nums">{formatMoney(p.paid)}</td>
                  <td className="py-1 pr-3 tabular-nums">{formatMoney(Math.round((p.approved - p.paid) * 100) / 100)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <td className="py-2 pr-3" colSpan={3}>Toplam eğitim maliyeti</td>
                <td className="py-2 pr-3 tabular-nums" colSpan={3}>{formatMoney(report.totalCost)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {report.people.length === 0 && <p className="text-sm text-zinc-500">Henüz hakediş yok.</p>}
      </Section>

      <Section
        title="Ücret tarifeleri"
        description="Öncelik: kişi + oturum > oturum > kişi > rolün genel tarifesi. Tarife değiştirilmez; yenisi eklenir ve en yenisi geçerli olur. Onaylı hakediş, onay anındaki tarifeyle kalır."
      >
        <div className="overflow-x-auto" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="py-1 pr-3">Rol</th>
                <th className="py-1 pr-3">Kişi</th>
                <th className="py-1 pr-3">Oturum</th>
                <th className="py-1 pr-3">Saatlik</th>
                <th className="py-1 pr-3">Eklenme</th>
                <th className="py-1 pr-3">Not</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--oda-kenar)]">
              {cards.map((c) => (
                <tr key={c.id}>
                  <td className="py-1 pr-3">{STAFF_ROLE_LABELS[c.role]}</td>
                  <td className="py-1 pr-3">{c.user?.name ?? "Herkes"}</td>
                  <td className="py-1 pr-3">{c.session?.title ?? "Tüm oturumlar"}</td>
                  <td className="py-1 pr-3 tabular-nums">{formatMoney(Number(c.hourlyRate))}</td>
                  <td className="py-1 pr-3">{formatDateTime(c.createdAt)}</td>
                  <td className="py-1 pr-3">{c.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {cards.length === 0 && <p className="text-sm text-zinc-500">Tarife yok. Onaydan önce en az rol bazında tarife ekleyin.</p>}
        {editable && (
          <ActionForm action={addRateCardAction.bind(null, event.id)} className="grid gap-3 sm:grid-cols-2 print:hidden" resetOnSuccess>
            <Select
              name="role"
              label="Rol"
              options={[
                { value: "INSTRUCTOR", label: "Eğitmen" },
                { value: "ASSISTANT", label: "Yardımcı eğitmen" },
              ]}
            />
            <Field name="hourlyRate" label="Saatlik ücret (TL)" inputMode="decimal" required />
            <Select
              name="userId"
              label="Kişi (isteğe bağlı)"
              options={[{ value: "", label: "Bu roldeki herkes" }, ...staff.map((s) => ({ value: s.userId, label: s.name }))]}
            />
            <Select
              name="sessionId"
              label="Oturum (isteğe bağlı)"
              options={[{ value: "", label: "Tüm oturumlar" }, ...sessions.map((s) => ({ value: s.id, label: s.title }))]}
            />
            <Field name="note" label="Not" />
            <div className="flex items-end">
              <SubmitButton pendingText="Ekleniyor…">Tarife ekle</SubmitButton>
            </div>
          </ActionForm>
        )}
      </Section>

      <Section
        title="Gerçekleşen süre ve onay"
        description="Biten oturumların gerçekleşen süresini girin; hakedişler onay bekler. Onaydan sonra süre ve tutar değiştirilemez."
      >
        {ended.length === 0 && <p className="text-sm text-zinc-500">Henüz biten oturum yok.</p>}
        <ul className="flex flex-col divide-y divide-[var(--oda-kenar)]">
          {ended.map((s) => {
            const sessionPayouts = payouts.filter((p) => p.sessionId === s.id);
            const locked = sessionPayouts.some((p) => p.status !== "PENDING");
            const pending = sessionPayouts.filter((p) => p.status === "PENDING").length;
            return (
              <li key={s.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{s.title}</span>
                  <span className="text-xs text-zinc-500">
                    {formatDateTime(s.startsAt)} · Planlanan {formatMinutes(s.plannedMinutes)}
                    {s.actualMinutes ? ` · Gerçekleşen ${formatMinutes(s.actualMinutes)}` : ""}
                  </span>
                </div>
                <p className="text-xs text-zinc-500">{s.staff.map((st) => `${st.user.name} (${STAFF_ROLE_LABELS[st.role]})`).join(", ")}</p>
                {editable && !locked && (
                  <div className="flex flex-wrap items-end gap-3 print:hidden">
                    <ActionForm action={recordMinutesAction.bind(null, event.id, s.id)} className="flex items-end gap-2">
                      <Field
                        name="actualMinutes"
                        label="Gerçekleşen (dk)"
                        type="number"
                        min={1}
                        max={720}
                        defaultValue={s.actualMinutes ?? s.plannedMinutes}
                      />
                      <SubmitButton variant="secondary" pendingText="Kaydediliyor…">Kaydet</SubmitButton>
                    </ActionForm>
                    {pending > 0 && (
                      <ActionForm action={approveSessionAction.bind(null, event.id, s.id)}>
                        <SubmitButton pendingText="Onaylanıyor…" confirm={`${pending} hakediş onaylanır; tutar bundan sonra yalnızca düzeltme kaydıyla değişir.`}>
                          Hakedişi onayla ({pending})
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                )}
                {locked && <p className="text-xs text-zinc-500">Onaylandı; değişiklik için hakediş listesinden düzeltme kaydı ekleyin.</p>}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Hakedişler" description="Onaylı tutar değişmez; gerekirse gerekçeli düzeltme kaydı eklenir (eksiltmek için eksi değer).">
        <ul className="flex flex-col divide-y divide-[var(--oda-kenar)]">
          {payouts.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  <span className="font-medium">{p.user.name}</span> · {p.session.title} · {STAFF_ROLE_LABELS[p.role]}
                </span>
                <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[p.status]}`}>{PAYOUT_STATUS_LABELS[p.status]}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-400">
                {formatMinutes(p.minutes)} × {formatMoney(p.hourlyRateNumber)}/sa = {formatMoney(p.amountNumber)}
                {p.adjustments.length > 0 && <> · Düzeltmelerle <strong>{formatMoney(p.total)}</strong></>}
                {p.paidAt && <> · Ödeme {formatDateTime(p.paidAt)}{p.paymentNote ? ` (${p.paymentNote})` : ""}</>}
              </p>
              {p.adjustments.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-zinc-600 dark:text-zinc-400">
                  {p.adjustments.map((a) => (
                    <li key={a.id}>
                      {Number(a.amountDelta) > 0 ? "+" : ""}
                      {formatMoney(Number(a.amountDelta))} — {a.reason} ({a.createdBy.name}, {formatDateTime(a.createdAt)})
                    </li>
                  ))}
                </ul>
              )}
              {editable && p.status !== "PENDING" && (
                <details className="print:hidden">
                  <summary className="cursor-pointer text-xs text-zinc-500">İşlemler</summary>
                  <div className="mt-2 grid gap-4 sm:grid-cols-2">
                    {p.status === "APPROVED" && (
                      <ActionForm action={markPaidAction.bind(null, event.id, p.id)}>
                        <Field name="paymentNote" label="Ödeme notu (dekont no vb.)" />
                        <SubmitButton pendingText="Kaydediliyor…" confirm={`${p.user.name} için ${formatMoney(p.total)} ödendi olarak kaydedilir. Bu işlem geri alınamaz.`}>
                          Ödendi olarak işaretle
                        </SubmitButton>
                      </ActionForm>
                    )}
                    <ActionForm action={adjustmentAction.bind(null, event.id, p.id)} resetOnSuccess>
                      <Field name="amountDelta" label="Düzeltme tutarı (TL, eksi olabilir)" inputMode="decimal" />
                      <Field name="reason" label="Gerekçe" />
                      <SubmitButton variant="secondary" pendingText="Ekleniyor…">Düzeltme ekle</SubmitButton>
                    </ActionForm>
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
        {payouts.length === 0 && <p className="text-sm text-zinc-500">Henüz hakediş yok.</p>}
      </Section>
    </div>
  );
}
