import { Suspense } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { toLocalInput } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { creativeCompletionList, ensureCreativeTypes } from "@/modules/creative/service";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { saveCreativeTypesAction } from "./actions";

export default function CreativeAdminPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/yaratici-girdiler">) {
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
  const editable = canDo("event.edit");

  const [types, settings, rows] = await Promise.all([
    ensureCreativeTypes(event.id),
    prisma.eventSettings.findUnique({ where: { eventId: event.id }, select: { creativeDeadline: true } }),
    creativeCompletionList(event.id),
  ]);
  const countOf = (kind: "CONCEPT" | "COLOR" | "SENTENCE") => types.find((t) => t.kind === kind)?.count ?? 0;
  const missing = rows.filter((r) => r.missing > 0);

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Girdi türleri ve süre"
        description="Her katılımcıdan istenecek girdi sayısı. Son tarih boşsa Game Jam (yarışma) aşamasının başlangıcı kullanılır."
      >
        <ActionForm action={saveCreativeTypesAction.bind(null, event.id)} className="grid gap-3 sm:grid-cols-3">
          <Field name="concept" label="Kavram" type="number" min={0} max={5} defaultValue={countOf("CONCEPT")} disabled={!editable} />
          <Field name="color" label="Renk" type="number" min={0} max={5} defaultValue={countOf("COLOR")} disabled={!editable} />
          <Field name="sentence" label="Cümle" type="number" min={0} max={5} defaultValue={countOf("SENTENCE")} disabled={!editable} />
          <Field
            name="deadline"
            label="Son düzenleme zamanı"
            type="datetime-local"
            defaultValue={settings?.creativeDeadline ? toLocalInput(settings.creativeDeadline) : ""}
            disabled={!editable}
          />
          {editable && (
            <div className="flex items-end sm:col-span-2">
              <SubmitButton pendingText="Kaydediliyor…">Kaydet</SubmitButton>
            </div>
          )}
        </ActionForm>
      </Section>

      <Section
        title={`Eksik girdisi olanlar (${missing.length}/${rows.length})`}
        description="Gizlilik gereği girdilerin içeriği organizatöre gösterilmez; yalnızca sayılar görünür."
      >
        <div className="overflow-x-auto" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="py-1 pr-3">Katılımcı</th>
                <th className="py-1 pr-3">E-posta</th>
                <th className="py-1 pr-3">Tamamlanan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--oda-kenar)]">
              {rows.map((r) => (
                <tr key={r.user.id}>
                  <td className="py-1 pr-3">{r.user.name}</td>
                  <td className="py-1 pr-3">{r.user.email}</td>
                  <td className="py-1 pr-3">
                    {r.filled}/{r.required}
                    {r.missing > 0 ? (
                      <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 font-bold">{r.missing} eksik</span>
                    ) : (
                      <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900 font-bold">Tamam</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <p className="text-sm text-zinc-500">Bu etkinlikte henüz katılımcı yok.</p>}
      </Section>
    </div>
  );
}
