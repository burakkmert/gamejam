import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { MEAL_LABELS, MEAL_ORDER, mealCost } from "@/modules/budget/rules";
import { cateringHeadcountSuggestion, listCatering } from "@/modules/budget/service";
import { loadManagedEvent } from "@/modules/events/guard";
import { formatMoney } from "@/modules/payouts/rules";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { removeCateringAction, saveCateringAction } from "../butce/actions";

export default function CateringPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/ikram">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

const dayLabel = (d: Date) =>
  d.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, canDo } = await loadManagedEvent(slug);
  if (!canDo("reports.view")) return <NoAccess />;
  const editable = canDo("budget.manage");

  const [meals, suggestion] = await Promise.all([listCatering(event.id), cateringHeadcountSuggestion(event.id)]);

  const days = new Map<string, typeof meals>();
  for (const m of meals) {
    const key = m.day.toISOString().slice(0, 10);
    days.set(key, [...(days.get(key) ?? []), m]);
  }
  for (const list of days.values()) list.sort((a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal));
  const total = meals.reduce((s, m) => s + mealCost(m.headcount, m.unitCostNumber), 0);
  const people = meals.reduce((s, m) => s + m.headcount, 0);

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="İkram planı"
        description="Plandaki toplam maliyet bütçeye otomatik gider olarak yansır. Aynı gün ve öğünü yeniden kaydetmek mevcut satırı günceller."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Fact label="Planlanan öğün" value={String(meals.length)} />
          <Fact label="Toplam porsiyon" value={people.toLocaleString("tr-TR")} />
          <Fact label="Toplam maliyet" value={formatMoney(Math.round(total * 100) / 100)} />
        </div>
        <p className="rounded-md bg-violet-50 px-3 py-2 text-sm text-violet-900 dark:bg-violet-500/10 dark:text-violet-200">
          Önerilen kişi sayısı: <strong>{suggestion.suggested}</strong> ({suggestion.participants} onaylı katılımcı + {suggestion.staff} kişilik ekip)
        </p>
        {days.size === 0 ? (
          <p className="text-sm text-zinc-500">Henüz plan yok.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {[...days.entries()].map(([key, list]) => (
              <div key={key} className="gj-kart">
                <p className="border-b px-4 py-2 text-sm font-medium border-[var(--oda-kenar)]">{dayLabel(list[0].day)}</p>
                <div className="overflow-x-auto" tabIndex={0}>
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-zinc-500">
                      <tr>
                        <th className="px-4 py-1">Öğün</th>
                        <th className="px-2 py-1">Kişi</th>
                        <th className="px-2 py-1">Kişi başı</th>
                        <th className="px-2 py-1">Tutar</th>
                        <th className="px-2 py-1">Tedarikçi</th>
                        {editable && <th className="py-1" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--oda-kenar)]">
                      {list.map((m) => (
                        <tr key={m.id}>
                          <td className="px-4 py-1.5">
                            {MEAL_LABELS[m.meal]}
                            {m.note && <span className="block text-xs text-zinc-500">{m.note}</span>}
                          </td>
                          <td className="px-2 py-1.5 tabular-nums">{m.headcount}</td>
                          <td className="px-2 py-1.5 tabular-nums">{formatMoney(m.unitCostNumber)}</td>
                          <td className="px-2 py-1.5 tabular-nums">{formatMoney(mealCost(m.headcount, m.unitCostNumber))}</td>
                          <td className="px-2 py-1.5 text-zinc-600 dark:text-zinc-400">{m.supplier || "—"}</td>
                          {editable && (
                            <td className="px-2 py-1.5 text-right">
                              <ActionForm action={removeCateringAction.bind(null, event.id, m.id)} className="inline-flex">
                                <SubmitButton variant="danger" pendingText="Çıkarılıyor…" confirm="Bu öğün ikram planından çıkarılır.">
                                  Çıkar
                                </SubmitButton>
                              </ActionForm>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
        {editable && (
          <ActionForm action={saveCateringAction.bind(null, event.id)} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Field name="day" label="Gün" type="date" />
              <Select name="meal" label="Öğün" options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_LABELS[m] }))} />
              <Field name="headcount" label="Kişi sayısı" type="number" min={1} defaultValue={suggestion.suggested || ""} />
              <Field name="unitCost" label="Kişi başı (TL)" inputMode="decimal" />
              <Field name="supplier" label="Tedarikçi" required={false} />
              <Field name="note" label="Not" required={false} hint="Ör. 5 vejetaryen" />
            </div>
            <SubmitButton>Plana kaydet</SubmitButton>
          </ActionForm>
        )}
      </Section>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="gj-kart px-4 py-3">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
