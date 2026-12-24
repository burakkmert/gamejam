import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { listEquipment, listTeamsForAssignment } from "@/modules/budget/service";
import { loadManagedEvent } from "@/modules/events/guard";
import { formatMoney } from "@/modules/payouts/rules";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import {
  addEquipmentAction,
  assignEquipmentAction,
  removeEquipmentAction,
  returnEquipmentAction,
  updateEquipmentQuantityAction,
} from "../butce/actions";

export default function EquipmentPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/envanter">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, canDo } = await loadManagedEvent(slug);
  if (!canDo("reports.view")) return <NoAccess />;
  const editable = canDo("budget.manage");

  const [items, teams] = await Promise.all([listEquipment(event.id), listTeamsForAssignment(event.id)]);
  const assignable = items.filter((i) => i.available > 0);
  const totalUnits = items.reduce((s, i) => s + i.quantity, 0);
  const outUnits = items.reduce((s, i) => s + (i.quantity - i.available), 0);

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Ekipman envanteri"
        description="Birim maliyet yalnızca etkinlik için satın alınan ekipmanda girilir; bütçeye gider olarak yansır. Ödünç ekipmanda boş bırakın."
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {items.length} kalem, {totalUnits} adet · şu an takımlarda {outUnits} adet
        </p>
        {items.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz ekipman yok.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((item) => (
              <li key={item.id} className="gj-kart flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {item.name}
                      {item.category && <span className="ml-2 text-xs font-normal text-zinc-500">{item.category}</span>}
                    </p>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                      Toplam {item.quantity} · boşta{" "}
                      <span className={item.available === 0 ? "font-medium text-rose-700 dark:text-rose-300" : "font-medium"}>{item.available}</span>
                      {item.unitCostNumber !== null && ` · birim ${formatMoney(item.unitCostNumber)}`}
                    </p>
                    {item.serialNumbers && <p className="mt-1 whitespace-pre-line text-xs text-zinc-500">Seri no: {item.serialNumbers}</p>}
                    {item.note && <p className="mt-1 text-xs text-zinc-500">{item.note}</p>}
                  </div>
                  {editable && (
                    <div className="flex flex-wrap items-end gap-2">
                      <ActionForm action={updateEquipmentQuantityAction.bind(null, event.id, item.id)} className="flex items-end gap-2">
                        <Field name="quantity" label="Adet" type="number" min={1} defaultValue={item.quantity} />
                        <SubmitButton variant="secondary">Güncelle</SubmitButton>
                      </ActionForm>
                      <ActionForm action={removeEquipmentAction.bind(null, event.id, item.id)} className="flex">
                        <SubmitButton variant="danger" pendingText="Çıkarılıyor…" confirm={`"${item.name}" envanterden çıkarılır.`}>
                          Envanterden çıkar
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  )}
                </div>
                {item.assignments.length > 0 && (
                  <div className="overflow-x-auto" tabIndex={0}>
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs text-zinc-500">
                        <tr>
                          <th className="py-1 pr-3">Takım</th>
                          <th className="py-1 pr-3">Adet</th>
                          <th className="py-1 pr-3">Verildi</th>
                          <th className="py-1 pr-3">İade</th>
                          <th className="py-1 pr-3">Not</th>
                          {editable && <th className="py-1" />}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--oda-kenar)]">
                        {item.assignments.map((a) => (
                          <tr key={a.id}>
                            <td className="py-1.5 pr-3">{a.team.name}</td>
                            <td className="py-1.5 pr-3 tabular-nums">{a.quantity}</td>
                            <td className="py-1.5 pr-3 text-zinc-600 dark:text-zinc-400">
                              {formatDateTime(a.assignedAt)} · {a.assignedBy.name}
                            </td>
                            <td className="py-1.5 pr-3">
                              {a.returnedAt ? (
                                <span className="text-zinc-500">{formatDateTime(a.returnedAt)}</span>
                              ) : (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900 font-bold">takımda</span>
                              )}
                            </td>
                            <td className="py-1.5 pr-3 text-zinc-500">{a.note}</td>
                            {editable && (
                              <td className="py-1.5 text-right">
                                {!a.returnedAt && (
                                  <ActionForm action={returnEquipmentAction.bind(null, event.id, a.id)} className="inline-flex">
                                    <SubmitButton variant="secondary" pendingText="Alınıyor…">
                                      İade al
                                    </SubmitButton>
                                  </ActionForm>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {editable && (
          <ActionForm action={addEquipmentAction.bind(null, event.id)} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field name="name" label="Ekipman" hint="Ör. Grafik tablet" />
              <Field name="category" label="Kategori" required={false} hint="Ör. Donanım" />
              <Field name="quantity" label="Adet" type="number" min={1} defaultValue={1} />
              <Field name="unitCost" label="Birim maliyet (TL)" inputMode="decimal" required={false} hint="Ödünçse boş bırakın" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextArea name="serialNumbers" label="Seri numaraları" rows={2} hint="İsteğe bağlı, her satıra bir tane" />
              <TextArea name="note" label="Not" rows={2} />
            </div>
            <SubmitButton>Envantere ekle</SubmitButton>
          </ActionForm>
        )}
      </Section>

      {editable && (
        <Section title="Takıma ekipman ver" description="Boştaki adetten fazlası verilemez. İade alınan ekipman yeniden boşa düşer.">
          {teams.length === 0 ? (
            <p className="text-sm text-zinc-500">Henüz takım kurulmadı.</p>
          ) : assignable.length === 0 ? (
            <p className="text-sm text-zinc-500">Boşta ekipman yok.</p>
          ) : (
            <ActionForm action={assignEquipmentAction.bind(null, event.id)} resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-4">
                <Select name="itemId" label="Ekipman" options={assignable.map((i) => ({ value: i.id, label: `${i.name} (boşta ${i.available})` }))} />
                <Select name="teamId" label="Takım" options={teams.map((t) => ({ value: t.id, label: t.name }))} />
                <Field name="quantity" label="Adet" type="number" min={1} defaultValue={1} />
                <Field name="note" label="Not" required={false} />
              </div>
              <SubmitButton>Ekipmanı ver</SubmitButton>
            </ActionForm>
          )}
        </Section>
      )}
    </div>
  );
}
