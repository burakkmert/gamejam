import { Suspense } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { prisma } from "@/lib/db";
import { formatDateTime, toLocalInput } from "@/lib/datetime";
import { loadManagedEvent } from "@/modules/events/guard";
import { currentPhase, PHASE_LABELS, PHASE_ORDER } from "@/modules/events/phases";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { updatePhasesAction } from "../actions";

export default function EventPhasesPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/takvim">) {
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

  const phases = await prisma.eventPhase.findMany({ where: { eventId: event.id } });
  const now = new Date();
  const current = currentPhase(phases, now);

  return (
    <Section
      title="Takvim"
      description="Başvuru, teslim ve değerlendirme gibi işlemler yalnızca ilgili aşama açıkken yapılabilir. Saatler Türkiye saatidir."
    >
      <p className="text-sm">
        Şu an açık aşama: <strong>{current ? PHASE_LABELS[current] : "yok"}</strong>{" "}
        <span className="text-zinc-500">({formatDateTime(now)})</span>
      </p>
      {!canEdit && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}
      <ActionForm action={updatePhasesAction.bind(null, event.id)}>
        {PHASE_ORDER.map((type) => {
          const phase = phases.find((p) => p.type === type);
          return (
            <fieldset key={type} className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-2 text-sm font-medium">{PHASE_LABELS[type]}</legend>
              <Field
                name={`${type}_startsAt`}
                label="Başlangıç"
                type="datetime-local"
                defaultValue={phase ? toLocalInput(phase.startsAt) : ""}
                disabled={!canEdit}
              />
              <Field
                name={`${type}_endsAt`}
                label="Bitiş"
                type="datetime-local"
                defaultValue={phase ? toLocalInput(phase.endsAt) : ""}
                disabled={!canEdit}
              />
            </fieldset>
          );
        })}
        {canEdit && <SubmitButton>Takvimi kaydet</SubmitButton>}
      </ActionForm>
    </Section>
  );
}
