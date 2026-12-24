import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { prisma } from "@/lib/db";
import { loadManagedEvent } from "@/modules/events/guard";
import { listStaffCandidates } from "@/modules/trainings/service";
import { Loading, NoAccess, Section } from "../../../ui";
import { deleteSessionAction, saveSessionAction } from "../actions";
import { SessionForm } from "../session-form";

export default function EditTrainingPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/egitimler/[sessionId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string; sessionId: string }> }) {
  const { slug, sessionId } = await params;
  const { event, canDo } = await loadManagedEvent(slug);
  if (!canDo("trainings.manage")) return <NoAccess />;
  const session = await prisma.trainingSession.findFirst({
    where: { id: sessionId, eventId: event.id },
    include: { staff: { select: { userId: true } } },
  });
  if (!session) notFound();
  const candidates = await listStaffCandidates(event.id);

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/yonetim/etkinlikler/${slug}/egitimler`} className="w-fit text-sm font-bold underline-offset-4 hover:underline">
        ← Eğitimler
      </Link>
      <Section title={session.title}>
        <SessionForm
          action={saveSessionAction.bind(null, event.id, session.id)}
          candidates={candidates}
          submitLabel="Değişiklikleri kaydet"
          initial={{ ...session, staffIds: session.staff.map((s) => s.userId) }}
        />
      </Section>
      <Section title="Oturumu sil" description="Yoklaması alınmış oturum silinemez.">
        <ActionForm action={deleteSessionAction.bind(null, event.id, slug, session.id)}>
          <SubmitButton variant="danger" pendingText="Siliniyor…" confirm={`"${session.title}" oturumu silinir.`}>
            Oturumu sil
          </SubmitButton>
        </ActionForm>
      </Section>
    </div>
  );
}
