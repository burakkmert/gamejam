import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Field, FileField, Select, SubmitButton, TextArea } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { fileUrl } from "@/lib/storage/files";
import { loadEventMember } from "@/modules/trainings/guard";
import { answerQuestionAction, addMaterialAction, askQuestionAction, rateSessionAction } from "../actions";

export default function SessionPage({ params }: PageProps<"/etkinlik/[slug]/program/[sessionId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

const box = "flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800";

async function Content({ params }: { params: Promise<{ slug: string; sessionId: string }> }) {
  const { slug, sessionId } = await params;
  const { event, actor, allowed, canDo } = await loadEventMember(slug, "trainings.view");
  if (!allowed) return <p className="text-sm">Eğitim programını görme yetkiniz yok.</p>;

  const session = await prisma.trainingSession.findFirst({
    where: { id: sessionId, eventId: event.id },
    include: {
      staff: { include: { user: { select: { name: true } } } },
      materials: { include: { file: { select: { originalName: true, sizeBytes: true } } }, orderBy: { createdAt: "asc" } },
      questions: {
        include: { askedBy: { select: { name: true } }, answeredBy: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      },
      ratings: { select: { userId: true, score: true } },
    },
  });
  if (!session) notFound();

  const now = new Date();
  const isParticipant = actor.roles.includes("PARTICIPANT");
  const myRating = session.ratings.find((r) => r.userId === actor.userId);
  const avg = session.ratings.length ? session.ratings.reduce((s, r) => s + r.score, 0) / session.ratings.length : null;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/etkinlik/${slug}/program`} className="text-sm text-zinc-500 hover:underline">
          ← Program
        </Link>
        <h1 className="text-2xl font-semibold">{session.title}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {formatDateTime(session.startsAt)} – {formatDateTime(session.endsAt)} · {session.plannedMinutes} dk
          {session.location ? ` · ${session.location}` : ""}
        </p>
        {session.staff.length > 0 && (
          <p className="text-sm">
            {session.staff.map((s) => `${s.user.name} (${s.role === "INSTRUCTOR" ? "eğitmen" : "yardımcı eğitmen"})`).join(", ")}
          </p>
        )}
        {session.description && <p className="mt-2 whitespace-pre-line text-sm">{session.description}</p>}
      </div>

      {canDo("attendance.take") && (
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href={`/etkinlik/${slug}/program/${session.id}/qr`} className="rounded-md bg-zinc-900 px-3 py-2 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            QR yoklamayı aç
          </Link>
          <Link href={`/etkinlik/${slug}/program/${session.id}/yoklama`} className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700">
            Elle yoklama
          </Link>
          {avg !== null && <span className="self-center text-zinc-500">Ortalama değerlendirme: {avg.toFixed(1)}/5 ({session.ratings.length})</span>}
        </div>
      )}

      <section className={box}>
        <h2 className="font-medium">Materyaller</h2>
        {session.materials.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz materyal yok.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {session.materials.map((m) => (
              <li key={m.id}>
                {m.fileId ? (
                  <a href={fileUrl(m.fileId)} target="_blank" rel="noopener noreferrer" className="underline">
                    {m.title} ({m.file?.originalName})
                  </a>
                ) : (
                  <a href={m.url ?? "#"} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                    {m.title}
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
        {canDo("trainings.materials.upload") && (
          <ActionForm action={addMaterialAction.bind(null, event.id, session.id)} upload={{ islem: "materyal", args: [event.id, session.id] }} resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="title" label="Başlık" />
              <Field name="url" label="Bağlantı (video, depo)" type="url" required={false} />
            </div>
            <FileField
              name="file"
              label="ya da dosya"
              accept=".pdf,.pptx,.docx,.xlsx,.zip,.png,.jpg,.jpeg,.mp4"
              hint="PDF, sunum, belge, ZIP (kaynak kodu), görsel ya da kısa MP4; en fazla 25 MB."
            />
            <SubmitButton pendingText="Yükleniyor…">Materyal ekle</SubmitButton>
          </ActionForm>
        )}
      </section>

      <section className={box}>
        <h2 className="font-medium">Sorular</h2>
        {session.questions.length === 0 && <p className="text-sm text-zinc-500">Henüz soru yok.</p>}
        <ul className="flex flex-col gap-3 text-sm">
          {session.questions.map((q) => (
            <li key={q.id} className="rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
              <p>
                <span className="font-medium">{q.askedBy.name}:</span> {q.body}
              </p>
              {q.answer ? (
                <p className="mt-1 border-l-2 border-zinc-300 pl-2">
                  <span className="font-medium">{q.answeredBy?.name ?? "Eğitmen"}:</span> {q.answer}
                </p>
              ) : (
                canDo("trainings.questions.answer") && (
                  <ActionForm action={answerQuestionAction.bind(null, event.id, q.id)} className="mt-2 flex flex-col gap-2">
                    <TextArea name="answer" label="Cevap" rows={2} required />
                    <SubmitButton variant="secondary" pendingText="…">
                      Cevapla
                    </SubmitButton>
                  </ActionForm>
                )
              )}
            </li>
          ))}
        </ul>
        {canDo("trainings.questions.ask") && (
          <ActionForm action={askQuestionAction.bind(null, event.id, session.id)} resetOnSuccess>
            <TextArea name="body" label="Sorunuz" rows={2} required />
            <SubmitButton variant="secondary" pendingText="Gönderiliyor…">
              Soru sor
            </SubmitButton>
          </ActionForm>
        )}
      </section>

      {isParticipant && session.startsAt <= now && (
        <section className={box}>
          <h2 className="font-medium">Bu eğitimi değerlendirin</h2>
          {myRating ? (
            <p className="text-sm">Bu oturuma {myRating.score}/5 verdiniz. Teşekkürler!</p>
          ) : (
            <ActionForm action={rateSessionAction.bind(null, event.id, session.id)}>
              <Select
                name="score"
                label="Puan"
                options={[
                  { value: "", label: "Seçin" },
                  ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n}` })),
                ]}
              />
              <TextArea name="comment" label="Yorum (isteğe bağlı)" rows={2} />
              <SubmitButton pendingText="Gönderiliyor…">Gönder</SubmitButton>
            </ActionForm>
          )}
        </section>
      )}
    </>
  );
}
