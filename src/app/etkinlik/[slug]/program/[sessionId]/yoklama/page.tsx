import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Select, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { loadEventMember } from "@/modules/trainings/guard";
import { ATTENDANCE_LABELS } from "@/modules/trainings/rules";
import { setAttendanceAction } from "../../actions";

export default function ManualAttendancePage({ params }: PageProps<"/etkinlik/[slug]/program/[sessionId]/yoklama">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

const STATUS_OPTIONS = Object.entries(ATTENDANCE_LABELS).map(([value, label]) => ({ value, label }));

async function Content({ params }: { params: Promise<{ slug: string; sessionId: string }> }) {
  const { slug, sessionId } = await params;
  const { event, allowed } = await loadEventMember(slug, "attendance.take");
  if (!allowed) return <p className="text-sm">Yoklama alma yetkiniz yok.</p>;

  const session = await prisma.trainingSession.findFirst({ where: { id: sessionId, eventId: event.id } });
  if (!session) notFound();
  const [participants, records, changes] = await Promise.all([
    prisma.eventRoleAssignment.findMany({
      where: { eventId: event.id, role: "PARTICIPANT" },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { user: { name: "asc" } },
    }),
    prisma.attendanceRecord.findMany({ where: { sessionId: session.id } }),
    prisma.attendanceChangeLog.findMany({
      where: { record: { sessionId: session.id } },
      include: { changedBy: { select: { name: true } }, record: { include: { user: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  return (
    <>
      <div>
        <Link href={`/etkinlik/${slug}/program/${session.id}`} className="text-sm text-zinc-500 hover:underline">
          ← {session.title}
        </Link>
        <h1 className="text-2xl font-semibold">Elle yoklama</h1>
        <p className="text-sm text-zinc-500">Her değişiklik eski ve yeni değeriyle kaydedilir.</p>
      </div>

      <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {participants.map((p) => {
          const record = records.find((r) => r.userId === p.user.id);
          return (
            <li key={p.user.id} className="flex flex-wrap items-end justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{p.user.name}</p>
                <p className="text-xs text-zinc-500">
                  {record ? `${ATTENDANCE_LABELS[record.status]} · ${record.method === "QR" ? "QR ile" : "elle"}` : "Kayıt yok"}
                </p>
              </div>
              <ActionForm action={setAttendanceAction.bind(null, event.id, session.id, p.user.id)} className="flex items-end gap-2">
                <Select name="status" label="Durum" defaultValue={record?.status ?? "PRESENT"} options={STATUS_OPTIONS} />
                <SubmitButton variant="secondary" pendingText="…">
                  Kaydet
                </SubmitButton>
              </ActionForm>
            </li>
          );
        })}
      </ul>
      {participants.length === 0 && <p className="text-sm text-zinc-500">Bu etkinlikte henüz katılımcı yok.</p>}

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Değişiklik kaydı</h2>
        <ul className="text-sm text-zinc-600 dark:text-zinc-400">
          {changes.map((c) => (
            <li key={c.id}>
              {formatDateTime(c.createdAt)} · {c.record.user.name}: {c.oldStatus ? ATTENDANCE_LABELS[c.oldStatus] : "—"} →{" "}
              {ATTENDANCE_LABELS[c.newStatus]} ({c.method === "QR" ? "QR" : c.changedBy?.name ?? "—"})
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
