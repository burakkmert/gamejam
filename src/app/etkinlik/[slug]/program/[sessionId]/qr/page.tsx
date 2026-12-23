import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/datetime";
import { loadEventMember } from "@/modules/trainings/guard";
import { isCheckInOpen } from "@/modules/trainings/rules";
import { checkInSettings } from "@/modules/trainings/service";
import { qrCodeAction } from "../../actions";
import { QrDisplay } from "./qr-display";

export default function QrPage({ params }: PageProps<"/etkinlik/[slug]/program/[sessionId]/qr">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center gap-6 px-6 py-10 text-center">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string; sessionId: string }> }) {
  const { slug, sessionId } = await params;
  const { event, allowed } = await loadEventMember(slug, "attendance.take");
  if (!allowed) return <p className="text-sm">Yoklama alma yetkiniz yok.</p>;

  const session = await prisma.trainingSession.findFirst({ where: { id: sessionId, eventId: event.id } });
  if (!session) notFound();
  const settings = await checkInSettings(event.id);
  const open = isCheckInOpen(session, settings, new Date());
  const initial = await qrCodeAction(event.id, session.id);
  const recorded = await prisma.attendanceRecord.count({ where: { sessionId: session.id } });

  return (
    <>
      <Link href={`/etkinlik/${slug}/program/${session.id}`} className="self-start text-sm text-zinc-500 hover:underline">
        ← {session.title}
      </Link>
      <h1 className="text-2xl font-semibold">QR yoklama</h1>
      {!open && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Bu oturum şu an yoklamaya açık değil ({formatDateTime(session.startsAt)}). QR okutulsa bile kayıt alınmaz.
        </p>
      )}
      {"error" in initial ? <p>{initial.error}</p> : <QrDisplay eventId={event.id} sessionId={session.id} initial={initial} />}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Katılımcılar kodu telefon kamerasıyla okutur. Kod her dakika yenilenir; eski kodun fotoğrafı işe yaramaz.
        Oturum başladıktan {settings.lateAfterMinutes} dakika sonra okutan &quot;geç&quot; sayılır.
        Şu ana kadar {recorded} kişi kaydedildi.
      </p>
    </>
  );
}
