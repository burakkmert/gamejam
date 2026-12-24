import { Suspense } from "react";
import { ActionForm, Checkbox, Field, Select, SubmitButton } from "@/components/form";
import { prisma } from "@/lib/db";
import { FIELD_TYPE_LABELS } from "@/modules/applications/dynamic-fields";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { addFormFieldAction, updateFormFieldAction } from "./actions";

const FIXED_FIELDS = [
  "Ad soyad, öğrenci numarası, telefon, e-posta",
  "Fakülte / bölüm, sınıf, genel not ortalaması",
  "Kategori (programcı / tasarımcı), transkript (PDF, en fazla 10 MB)",
  "İsteğe bağlı: GitHub, portfolyo, deneyim, teknolojiler, motivasyon",
];

export default function ApplicationFormPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/basvuru-formu">) {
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
  const canEdit = canDo("event.edit");

  const fields = await prisma.applicationFormField.findMany({
    where: { eventId: event.id },
    orderBy: [{ isActive: "desc" }, { order: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { answers: true } } },
  });

  return (
    <div className="flex flex-col gap-6">
      {!canEdit && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section title="Sabit alanlar" description="Her başvuruda istenir; kaldırılamaz.">
        <ul className="list-disc pl-5 text-sm text-zinc-700 dark:text-zinc-300">
          {FIXED_FIELDS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </Section>

      <Section title="Ek sorular" description="Formdan kaldırılan sorunun önceki cevapları silinmez.">
        {fields.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz ek soru yok.</p>
        ) : (
          <ul className="gj-kart divide-y divide-[var(--oda-kenar)] overflow-hidden">
            {fields.map((f) => (
              <li key={f.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm ${f.isActive ? "" : "opacity-60"}`}>
                <div>
                  <p className="font-medium">{f.label}</p>
                  <p className="text-xs text-zinc-500">
                    {FIELD_TYPE_LABELS[f.type]} · {f.required ? "Zorunlu" : "İsteğe bağlı"}
                    {f.options.length > 0 ? ` · ${f.options.join(", ")}` : ""} · {f._count.answers} cevap
                    {f.isActive ? "" : " · Formdan kaldırıldı"}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex gap-2">
                    {f.isActive && (
                      <ActionForm action={updateFormFieldAction.bind(null, event.id, f.id, { required: !f.required })} className="flex">
                        <SubmitButton variant="secondary" pendingText="…">
                          {f.required ? "İsteğe bağlı yap" : "Zorunlu yap"}
                        </SubmitButton>
                      </ActionForm>
                    )}
                    <ActionForm action={updateFormFieldAction.bind(null, event.id, f.id, { isActive: !f.isActive })} className="flex">
                      {f.isActive ? (
                        <SubmitButton variant="danger" pendingText="…" confirm={`"${f.label}" alanı başvuru formundan kaldırılır; önceki cevaplar silinmez, alan geri eklenebilir.`}>
                          Formdan kaldır
                        </SubmitButton>
                      ) : (
                        <SubmitButton variant="secondary" pendingText="…">
                          Geri ekle
                        </SubmitButton>
                      )}
                    </ActionForm>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {canEdit && (
          <ActionForm action={addFormFieldAction.bind(null, event.id)} resetOnSuccess>
            <Field name="label" label="Soru" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                name="type"
                label="Alan türü"
                options={Object.entries(FIELD_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
              />
              <Field name="options" label="Seçenekler" required={false} hint="Yalnızca seçenek listesi için; virgülle ayırın" />
            </div>
            <Checkbox name="required" label="Zorunlu alan" />
            <SubmitButton pendingText="Ekleniyor…">Soruyu ekle</SubmitButton>
          </ActionForm>
        )}
      </Section>
    </div>
  );
}
