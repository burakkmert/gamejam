import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { getRoleView } from "@/modules/accounts/role-view";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { TICKET_STATUS_LABELS } from "@/modules/jam/rules";
import { listTickets } from "@/modules/jam/service";
import { loadEventMember } from "@/modules/trainings/guard";
import { claimTicketAction, resolveTicketAction } from "./actions";

export const metadata: Metadata = { title: "Destek talepleri" };

export default function SupportPage({ params }: PageProps<"/etkinlik/[slug]/destek">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, actor, allowed, canDo } = await loadEventMember(slug, "support.handle");
  if (!allowed) return <p className="text-sm">Destek taleplerini yalnızca eğitmenler ve organizatörler görür.</p>;
  const view = await getRoleView();
  const tickets = await listTickets(event.id);
  const manage = canDo("teams.manage");

  return (
    <>
      <RoomPageHead zone="desks" name={view.panelTitle ?? undefined} title="Destek talepleri" lead={`${event.name}: takımların açtığı talepleri üstlen ve çöz.`}>
        <Link href="/panel" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← Panel
        </Link>
      </RoomPageHead>
      {tickets.length === 0 ? (
        <p className="gj-kart px-5 py-4 text-sm text-zinc-600 dark:text-zinc-400">Talep yok.</p>
      ) : (
        <ul className="gj-kart flex flex-col divide-y-2 divide-[var(--oda-kenar)] overflow-hidden">
          {tickets.map((t) => (
            <li key={t.id} className="flex flex-col gap-2 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-bold">{t.title}</span>
                <span className="gj-cip">{TICKET_STATUS_LABELS[t.status]}</span>
              </div>
              <p className="text-xs text-zinc-500">
                <Link href={`/etkinlik/${slug}/takim/${t.team.id}`} className="font-bold underline">
                  {t.team.name}
                </Link>{" "}
                · {t.openedBy.name} · {formatDateTime(t.createdAt)}
                {t.claimedBy ? ` · Üstlenen: ${t.claimedBy.name}` : ""}
              </p>
              <p className="whitespace-pre-line">{t.body}</p>
              {t.resolution && <p className="text-emerald-800 dark:text-emerald-300">Çözüm: {t.resolution}</p>}
              {t.status === "OPEN" && (
                <ActionForm action={claimTicketAction.bind(null, event.id, t.id)}>
                  <SubmitButton variant="secondary" pendingText="Üstleniliyor…">Üstlen</SubmitButton>
                </ActionForm>
              )}
              {t.status === "CLAIMED" && (t.claimedBy?.id === actor.userId || manage) && (
                <ActionForm action={resolveTicketAction.bind(null, event.id, t.id)} className="flex flex-wrap items-end gap-2">
                  <Field name="resolution" label="Çözüm" />
                  <SubmitButton pendingText="Kapatılıyor…">Çözüldü</SubmitButton>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
