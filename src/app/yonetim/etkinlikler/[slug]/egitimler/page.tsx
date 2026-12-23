import Link from "next/link";
import { Suspense } from "react";
import { formatDateTime } from "@/lib/datetime";
import { loadManagedEvent } from "@/modules/events/guard";
import { listSessions, listStaffCandidates } from "@/modules/trainings/service";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { saveSessionAction } from "./actions";
import { SessionForm } from "./session-form";

export default function TrainingsPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/egitimler">) {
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
  const canManage = canDo("trainings.manage");
  const [sessions, candidates] = await Promise.all([listSessions(event.id), listStaffCandidates(event.id)]);

  return (
    <div className="flex flex-col gap-6">
      {!canManage && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}
      <Section title="Eğitim oturumları" description="Saat ya da yer değişirse katılımcılara ve eğitmenlere e-posta gider.">
        {sessions.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz oturum yok.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <Link href={`/yonetim/etkinlikler/${slug}/egitimler/${s.id}`} className="font-medium hover:underline">
                    {s.title}
                  </Link>
                  <p className="text-xs text-zinc-500">
                    {formatDateTime(s.startsAt)} · {s.plannedMinutes} dk{s.location ? ` · ${s.location}` : ""} ·{" "}
                    {s.staff.map((st) => st.user.name).join(", ") || "eğitmen atanmadı"}
                  </p>
                </div>
                <div className="flex gap-3 text-xs text-zinc-500">
                  <span>{s._count.materials} materyal</span>
                  <span>{s._count.questions} soru</span>
                  <span>{s._count.attendance} yoklama</span>
                  <Link href={`/etkinlik/${slug}/program/${s.id}`} className="underline">
                    Oturum sayfası
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {canManage && (
        <Section title="Yeni oturum">
          <SessionForm action={saveSessionAction.bind(null, event.id, null)} candidates={candidates} submitLabel="Oturumu ekle" resetOnSuccess />
        </Section>
      )}
    </div>
  );
}
