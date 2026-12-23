import { redirect } from "next/navigation";
import { Suspense } from "react";
import { findMyTeamId } from "@/modules/teams/service";
import { loadEventMember } from "@/modules/trainings/guard";

export default function MyTeamPage({ params }: PageProps<"/etkinlik/[slug]/takim">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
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
  return <p className="text-sm">Henüz bir takımda değilsiniz. Takımlar kurulduğunda burada görünecek.</p>;
}
