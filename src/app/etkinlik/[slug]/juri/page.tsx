import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { myAssignments } from "@/modules/jury/service";
import { loadEventMember } from "@/modules/trainings/guard";

export const metadata: Metadata = { title: "Jüri değerlendirmesi" };

const STATUS = { DRAFT: "Taslak", SUBMITTED: "Onaylandı" } as const;

export default function JuryHomePage({ params }: PageProps<"/etkinlik/[slug]/juri">) {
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
  const { event, actor, allowed } = await loadEventMember(slug, "jury.evaluate");
  if (!allowed) return <p className="text-sm">Bu sayfa yalnızca jüri üyeleri içindir.</p>;
  const rows = await myAssignments(actor);
  return (
    <>
      <div>
        <Link href="/panel" className="text-sm text-zinc-500 hover:underline">
          ← Panel
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Jüri değerlendirmesi</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{event.name} · Yalnızca size atanan oyunlar listelenir.</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Size henüz oyun atanmadı.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {rows.map((r) => (
            <li key={r.game.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <Link href={`/etkinlik/${slug}/juri/${r.game.id}`} className="font-medium hover:underline">
                {r.game.title} <span className="font-normal text-zinc-500">· {r.game.team.name}</span>
              </Link>
              <span className="text-xs">{r.status ? STATUS[r.status] : "Başlanmadı"}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
