import { Suspense } from "react";
import { ActionForm, Checkbox, Field, SubmitButton, TextArea } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { loadManagedEvent } from "@/modules/events/guard";
import { ROLE_LABELS } from "@/modules/events/labels";
import { listAnnouncements, listTemplates } from "@/modules/notify/service";
import { TEMPLATE_VARIABLES } from "@/modules/notify/template";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { cancelAnnouncementAction, createAnnouncementAction, resetTemplateAction, saveTemplateAction } from "./actions";

const ROLES = ["PARTICIPANT", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "ORGANIZER", "APPLICANT"] as const;

export default function AnnouncementsPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/duyurular">) {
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
  const editable = canDo("announcements.manage");
  const [announcements, templates] = await Promise.all([listAnnouncements(event.id), listTemplates(event.id)]);

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      {editable && (
        <Section title="Yeni duyuru" description="Rol seçmezseniz etkinlikteki herkese gider. Yayın zamanı boşsa hemen yayınlanır.">
          <ActionForm action={createAnnouncementAction.bind(null, event.id)} resetOnSuccess>
            <Field name="title" label="Başlık" />
            <TextArea name="body" label="Metin" rows={4} />
            <fieldset className="flex flex-wrap gap-4">
              <legend className="mb-1 text-sm font-medium">Hedef roller</legend>
              {ROLES.map((r) => (
                <Checkbox key={r} name={`role_${r}`} label={ROLE_LABELS[r] ?? r} />
              ))}
            </fieldset>
            <Field name="publishAt" label="Yayın zamanı (isteğe bağlı)" type="datetime-local" />
            <Checkbox name="sendEmail" label="E-posta da gönder" />
            <SubmitButton pendingText="Kaydediliyor…">Duyuruyu kaydet</SubmitButton>
          </ActionForm>
        </Section>
      )}

      <Section title="Duyurular">
        {announcements.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz duyuru yok.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--oda-kenar)]">
            {announcements.map((a) => (
              <li key={a.id} className="flex flex-col gap-1 py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{a.title}</span>
                  <span className="text-xs text-zinc-500">
                    {a.publishedAt ? `Yayınlandı ${formatDateTime(a.publishedAt)} · ${a.recipientCount} kişi` : `Planlandı: ${formatDateTime(a.publishAt)}`}
                  </span>
                </div>
                <p className="text-xs text-zinc-500">
                  Hedef: {a.audience.length ? a.audience.map((r) => ROLE_LABELS[r] ?? r).join(", ") : "herkes"}
                  {a.sendEmail ? " · e-posta" : ""} · {a.createdBy.name}
                </p>
                <p className="whitespace-pre-line">{a.body}</p>
                {editable && !a.publishedAt && (
                  <ActionForm action={cancelAnnouncementAction.bind(null, event.id, a.id)}>
                    <SubmitButton variant="danger" confirm={`"${a.title}" duyurusu iptal edilir ve yayınlanmaz.`}>İptal et</SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="E-posta şablonları"
        description={`Kullanılabilir değişkenler: ${Object.entries(TEMPLATE_VARIABLES)
          .map(([k, v]) => `{{${k}}} (${v})`)
          .join(", ")}. Değerler güvenli biçimde (HTML kaçışlanarak) yerleştirilir.`}
      >
        <div className="flex flex-col gap-4">
          {templates.map((t) => (
            <details key={t.key} className="gj-kart p-3">
              <summary className="cursor-pointer text-sm font-medium">
                {t.label} {t.customized && <span className="text-xs text-zinc-500">(özelleştirildi)</span>}
              </summary>
              <ActionForm action={saveTemplateAction.bind(null, event.id, t.key)} className="mt-3 flex flex-col gap-3">
                <Field name="subject" label="Konu" defaultValue={t.subject} disabled={!editable} />
                <TextArea name="body" label="Metin" rows={5} defaultValue={t.body} disabled={!editable} />
                {editable && <SubmitButton variant="secondary">Kaydet</SubmitButton>}
              </ActionForm>
              {editable && t.customized && (
                <ActionForm action={resetTemplateAction.bind(null, event.id, t.key)} className="mt-2">
                  <SubmitButton variant="secondary">Varsayılana döndür</SubmitButton>
                </ActionForm>
              )}
            </details>
          ))}
        </div>
      </Section>
    </div>
  );
}
