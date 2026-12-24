import { Suspense } from "react";
import { ActionForm, Field, SubmitButton, TextArea } from "@/components/form";
import { prisma } from "@/lib/db";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { addFaqAction, addSponsorAction, removeFaqAction, removeSponsorAction } from "../actions";

export default function EventContentPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/icerik">) {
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

  const [sponsors, faqs] = await Promise.all([
    prisma.eventSponsor.findMany({ where: { eventId: event.id }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    prisma.eventFaq.findMany({ where: { eventId: event.id }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      {!canEdit && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section title="Sponsorlar">
        {sponsors.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz sponsor eklenmedi.</p>
        ) : (
          <ul className="gj-kart divide-y divide-[var(--oda-kenar)] overflow-hidden">
            {sponsors.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{s.name}</p>
                  <p className="text-xs text-zinc-500">{[s.tier, s.url].filter(Boolean).join(" · ")}</p>
                </div>
                {canEdit && (
                  <ActionForm action={removeSponsorAction.bind(null, event.id, s.id)} className="flex items-center gap-2">
                    <SubmitButton variant="danger" pendingText="Kaldırılıyor…" confirm={`"${s.name}" sponsorlardan kaldırılır.`}>
                      Kaldır
                    </SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <ActionForm action={addSponsorAction.bind(null, event.id)} resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field name="name" label="Sponsor adı" />
              <Field name="tier" label="Düzey" required={false} hint="Ör. Ana sponsor" />
              <Field name="url" label="Web sitesi" type="url" required={false} />
            </div>
            <SubmitButton pendingText="Ekleniyor…">Sponsor ekle</SubmitButton>
          </ActionForm>
        )}
      </Section>

      <Section title="Sık sorulan sorular">
        {faqs.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz soru eklenmedi.</p>
        ) : (
          <ul className="gj-kart divide-y divide-[var(--oda-kenar)] overflow-hidden">
            {faqs.map((f) => (
              <li key={f.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
                <div className="max-w-prose">
                  <p className="font-medium">{f.question}</p>
                  <p className="whitespace-pre-line text-zinc-600 dark:text-zinc-400">{f.answer}</p>
                </div>
                {canEdit && (
                  <ActionForm action={removeFaqAction.bind(null, event.id, f.id)} className="flex items-center gap-2">
                    <SubmitButton variant="danger" pendingText="Kaldırılıyor…" confirm={`"${f.question}" sorusu kaldırılır.`}>
                      Kaldır
                    </SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <ActionForm action={addFaqAction.bind(null, event.id)} resetOnSuccess>
            <Field name="question" label="Soru" />
            <TextArea name="answer" label="Cevap" rows={3} required />
            <SubmitButton pendingText="Ekleniyor…">Soru ekle</SubmitButton>
          </ActionForm>
        )}
      </Section>
    </div>
  );
}
