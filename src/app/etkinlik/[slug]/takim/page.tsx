import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { getRoleView } from "@/modules/accounts/role-view";
import { findMyTeamId } from "@/modules/teams/service";
import { loadEventMember } from "@/modules/trainings/guard";

export const metadata: Metadata = { title: "Takımım" };

export default function MyTeamPage({ params }: PageProps<"/etkinlik/[slug]/takim">) {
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
  const { event, actor } = await loadEventMember(slug, "teams.view");
  const teamId = await findMyTeamId(event.id, actor.userId);
  if (teamId) redirect(`/etkinlik/${slug}/takim/${teamId}`);
  const view = await getRoleView();
  return (
    <>
      <RoomPageHead zone="desks" name={view.panelTitle ?? undefined} title="Takımım" lead="Takım çalışma alanın: görev panosu, devlog ve oyun teslimi.">
        <Link href={`/etkinlik/${slug}`} className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← {event.name}
        </Link>
      </RoomPageHead>
      <p className="gj-kart px-5 py-4 text-sm">Henüz bir takımda değilsiniz. Takımlar kurulduğunda burada görünecek.</p>
    </>
  );
}
