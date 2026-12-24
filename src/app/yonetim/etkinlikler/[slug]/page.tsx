import { Suspense } from "react";
import { ActionForm, Field, SubmitButton, TextArea } from "@/components/form";
import { prisma } from "@/lib/db";
import { loadManagedEvent } from "@/modules/events/guard";
import { allowedTransitions, publishBlockers, TRANSITION_LABELS } from "@/modules/events/status";
import { Loading, NoAccess, ReadOnlyNotice, Section, StatusBadge } from "../ui";
import { changeStatusAction, updateEventInfoAction } from "./actions";

export default function EventGeneralPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, actor, allowed, canDo } = await loadManagedEvent(slug);
  if (!allowed) return <NoAccess />;

  const canEdit = canDo("event.edit");
  const [settings, phases] = await Promise.all([
    prisma.eventSettings.findUnique({ where: { eventId: event.id }, select: { eventId: true } }),
    prisma.eventPhase.findMany({ where: { eventId: event.id }, select: { type: true } }),
  ]);
  const blockers =
    event.status === "DRAFT"
      ? publishBlockers({
          hasSettings: Boolean(settings),
          phaseTypes: phases.map((p) => p.type),
          hasActiveTheme: Boolean(event.activeThemeId),
        })
      : [];
  const transitions = canEdit ? allowedTransitions(event.status, { isSystemAdmin: actor.isSystemAdmin }) : [];

  return (
    <div className="flex flex-col gap-6">
      <Section title="Durum" description="Taslak etkinlik yalnızca yönetim ekibine görünür. Arşivlenen etkinlik değiştirilemez.">
        <div className="flex items-center gap-2 text-sm">
          Şu anki durum: <StatusBadge status={event.status} />
        </div>
        {blockers.length > 0 && (
          <ul className="list-disc pl-5 text-sm text-amber-900">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
        {transitions.length > 0 && (
          <div className="flex flex-wrap gap-3">
            {transitions.map((to) => (
              <ActionForm key={to} action={changeStatusAction.bind(null, event.id, to)}>
                {to === "ARCHIVED" ? (
                  <SubmitButton
                    variant="danger"
                    pendingText="İşleniyor…"
                    confirm="Etkinlik arşivlenir: bilgileri salt okunur olur ve arşiv sayfasında görünür. Yalnızca sistem yöneticisi arşivden çıkarabilir."
                  >
                    {TRANSITION_LABELS[`${event.status}->${to}`]}
                  </SubmitButton>
                ) : (
                  <SubmitButton variant="secondary" pendingText="İşleniyor…">
                    {TRANSITION_LABELS[`${event.status}->${to}`]}
                  </SubmitButton>
                )}
              </ActionForm>
            ))}
          </div>
        )}
      </Section>

      <Section title="Genel bilgiler">
        {!canEdit && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}
        <ActionForm action={updateEventInfoAction.bind(null, event.id)}>
          <Field name="name" label="Etkinlik adı" defaultValue={event.name} disabled={!canEdit} />
          <Field name="year" label="Yıl" type="number" defaultValue={event.year} disabled={!canEdit} />
          <TextArea name="description" label="Açıklama" defaultValue={event.description} disabled={!canEdit} />
          <Field name="location" label="Konum" defaultValue={event.location} required={false} disabled={!canEdit} />
          <Field
            name="contactEmail"
            label="İletişim e-postası"
            type="email"
            defaultValue={event.contactEmail ?? ""}
            required={false}
            disabled={!canEdit}
          />
          <TextArea name="rules" label="Kurallar" rows={6} defaultValue={event.rules} disabled={!canEdit} />
          {canEdit && <SubmitButton>Kaydet</SubmitButton>}
        </ActionForm>
      </Section>
    </div>
  );
}
