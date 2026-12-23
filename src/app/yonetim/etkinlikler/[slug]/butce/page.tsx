import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, FileField, Select, SubmitButton } from "@/components/form";
import { fileUrl } from "@/lib/storage/files";
import { BUDGET_CATEGORIES, BUDGET_KIND_LABELS, CONTRIBUTION_LABELS, type CostLine } from "@/modules/budget/rules";
import { listBudgetItems, listSponsorsWithFinance, loadCostReport } from "@/modules/budget/service";
import { loadManagedEvent } from "@/modules/events/guard";
import { formatMoney } from "@/modules/payouts/rules";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { addBudgetItemAction, removeBudgetItemAction, updateSponsorFinanceAction } from "./actions";

export default function BudgetPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/butce">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

// Tür varsayılan olarak "Gider" olduğu için gider kategorileri önce gelir.
const CATEGORY_OPTIONS = [
  ...BUDGET_CATEGORIES.EXPENSE.map((c) => ({ value: c, label: `Gider · ${c}` })),
  ...BUDGET_CATEGORIES.INCOME.map((c) => ({ value: c, label: `Gelir · ${c}` })),
];

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, actor, canDo } = await loadManagedEvent(slug);
  if (!canDo("reports.view")) return <NoAccess />;
  const editable = canDo("budget.manage");

  const [report, items, sponsors] = await Promise.all([
    loadCostReport(actor),
    listBudgetItems(event.id),
    listSponsorsWithFinance(event.id),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const base = `/yonetim/etkinlikler/${slug}`;

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Maliyet raporu"
        description="Onaylı hakedişler, ikram planı, etkinlik için satın alınan ekipman ve nakdi sponsorluklar otomatik hesaplanır; elle girilmez."
      >
        <dl className="grid gap-3 sm:grid-cols-3">
          <Total label="Toplam gelir" value={report.totalIncome} tone="emerald" />
          <Total label="Toplam gider" value={report.totalExpense} tone="rose" />
          <Total label={report.net < 0 ? "Bütçe açığı" : "Kalan bütçe"} value={report.net} tone={report.net < 0 ? "rose" : "violet"} />
        </dl>
        <div className="flex flex-wrap gap-2">
          <a href={`${base}/butce/disa-aktar`} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
            CSV indir
          </a>
          <a href={`${base}/butce/pdf`} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
            PDF indir
          </a>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Lines title="Gelirler" lines={report.income} total={report.totalIncome} />
          <Lines title="Giderler" lines={report.expense} total={report.totalExpense} />
        </div>
        {report.inKind.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-medium">Ayni sponsorluklar</h3>
            <p className="text-xs text-zinc-500">Nakit akışına girmez; tahmini değerleriyle bilgi için listelenir.</p>
            <ul className="text-sm">
              {report.inKind.map((s) => (
                <li key={s.name}>
                  <span className="font-medium">{s.name}</span>
                  {s.note && <span className="text-zinc-600 dark:text-zinc-400"> — {s.note}</span>}
                  {s.value !== null && <span className="text-zinc-500"> (tahmini {formatMoney(s.value)})</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section
        title="Sponsorluklar"
        description="Sponsor eklemek ya da kaldırmak için Sponsor ve SSS sayfasını kullanın. Burada katkı türü, tutar ve logo düzenlenir."
      >
        {sponsors.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Henüz sponsor yok.{" "}
            <Link href={`${base}/icerik`} className="underline">
              Sponsor ekle
            </Link>
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {sponsors.map((s) => (
              <li key={s.id} className="flex flex-col gap-3 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  {s.logoFileId ? (
                    // eslint-disable-next-line @next/next/no-img-element -- dosyalar kendi uç noktamızdan, boyutları değişken
                    <img src={fileUrl(s.logoFileId)} alt={`${s.name} logosu`} className="h-10 w-auto max-w-32 rounded bg-white object-contain p-1" />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded bg-zinc-100 text-xs text-zinc-500 dark:bg-zinc-800">logo</span>
                  )}
                  <div>
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-zinc-500">
                      {CONTRIBUTION_LABELS[s.contribution]}
                      {s.amountNumber !== null && ` · ${formatMoney(s.amountNumber)}`}
                      {s.tier && ` · ${s.tier}`}
                    </p>
                  </div>
                </div>
                {editable && (
                  <ActionForm action={updateSponsorFinanceAction.bind(null, event.id, s.id)}>
                    <div className="grid gap-3 sm:grid-cols-4">
                      <Select
                        name="contribution"
                        label="Katkı türü"
                        defaultValue={s.contribution}
                        options={[
                          { value: "CASH", label: "Nakdi (bütçeye gelir)" },
                          { value: "IN_KIND", label: "Ayni (ürün, hizmet)" },
                        ]}
                      />
                      <Field
                        name="amount"
                        label="Tutar (TL)"
                        inputMode="decimal"
                        required={false}
                        defaultValue={s.amountNumber ?? ""}
                        hint="Aynide tahmini değer"
                      />
                      <Field name="inKindNote" label="Ayni katkı açıklaması" required={false} defaultValue={s.inKindNote} />
                      <FileField name="logo" label="Logo" accept="image/png,image/jpeg,image/webp" hint="PNG, JPEG ya da WebP" />
                    </div>
                    <SubmitButton variant="secondary">Kaydet</SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Elle girilen kalemler" description="Fakülte desteği, ödüller, basılı materyal gibi otomatik hesaplanmayan gelir ve giderler.">
        {items.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz kalem yok.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1 pr-3">Tarih</th>
                  <th className="py-1 pr-3">Tür</th>
                  <th className="py-1 pr-3">Kategori</th>
                  <th className="py-1 pr-3">Açıklama</th>
                  <th className="py-1 pr-3 text-right">Tutar</th>
                  <th className="py-1 pr-3">Giren</th>
                  {editable && <th className="py-1" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                {items.map((i) => (
                  <tr key={i.id}>
                    <td className="py-1.5 pr-3 tabular-nums">{i.occurredOn.toISOString().slice(0, 10)}</td>
                    <td className="py-1.5 pr-3">
                      <span className={i.kind === "INCOME" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}>
                        {BUDGET_KIND_LABELS[i.kind]}
                      </span>
                    </td>
                    <td className="py-1.5 pr-3">{i.category}</td>
                    <td className="py-1.5 pr-3">{i.description}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{formatMoney(i.amountNumber)}</td>
                    <td className="py-1.5 pr-3 text-zinc-500">{i.createdBy.name}</td>
                    {editable && (
                      <td className="py-1.5 text-right">
                        <ActionForm action={removeBudgetItemAction.bind(null, event.id, i.id)} className="inline-flex">
                          <SubmitButton variant="danger" pendingText="Siliniyor…">
                            Sil
                          </SubmitButton>
                        </ActionForm>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {editable && (
          <ActionForm action={addBudgetItemAction.bind(null, event.id)} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-5">
              <Select
                name="kind"
                label="Tür"
                options={[
                  { value: "EXPENSE", label: "Gider" },
                  { value: "INCOME", label: "Gelir" },
                ]}
              />
              <Select name="category" label="Kategori" options={CATEGORY_OPTIONS} />
              <Field name="description" label="Açıklama" />
              <Field name="amount" label="Tutar (TL)" inputMode="decimal" />
              <Field name="occurredOn" label="Tarih" type="date" defaultValue={today} />
            </div>
            <SubmitButton>Kalem ekle</SubmitButton>
          </ActionForm>
        )}
      </Section>
    </div>
  );
}

function Total({ label, value, tone }: { label: string; value: number; tone: "emerald" | "rose" | "violet" }) {
  const color = {
    emerald: "text-emerald-700 dark:text-emerald-300",
    rose: "text-rose-700 dark:text-rose-300",
    violet: "text-violet-700 dark:text-violet-300",
  }[tone];
  return (
    <div className="rounded-lg border border-zinc-200 px-4 py-3 dark:border-zinc-800">
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className={`text-2xl font-semibold tabular-nums ${color}`}>{formatMoney(value)}</dd>
    </div>
  );
}

function Lines({ title, lines, total }: { title: string; lines: CostLine[]; total: number }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {lines.length === 0 ? (
        <p className="text-sm text-zinc-500">Kalem yok.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
            {lines.map((l) => (
              <tr key={l.category}>
                <td className="py-1.5 pr-3">
                  {l.category}
                  {l.automatic && (
                    <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">
                      otomatik
                    </span>
                  )}
                </td>
                <td className="py-1.5 text-right tabular-nums">{formatMoney(l.amount)}</td>
              </tr>
            ))}
            <tr className="font-medium">
              <td className="py-1.5 pr-3">Toplam</td>
              <td className="py-1.5 text-right tabular-nums">{formatMoney(total)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
