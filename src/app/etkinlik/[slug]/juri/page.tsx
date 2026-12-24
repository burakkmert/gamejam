import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminHead, Rozet } from "@/app/yonetim/etkinlikler/ui";
import { myAssignments } from "@/modules/jury/service";
import { loadEventMember } from "@/modules/trainings/guard";

export const metadata: Metadata = { title: "Jüri değerlendirmesi" };

const STATUS = { DRAFT: "Taslak", SUBMITTED: "Onaylandı" } as const;

export default function JuryHomePage({ params }: PageProps<"/etkinlik/[slug]/juri">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 sm:px-6 py-10">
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
      <AdminHead
        back={{ href: "/panel", label: "Panel" }}
        title="Jüri değerlendirmesi"
        lead={`${event.name} · Yalnızca size atanan oyunlar listelenir.`}
      />
      {rows.length === 0 ? (
        <p className="gj-kart px-4 py-3 text-sm text-zinc-600 dark:text-zinc-400">Size henüz oyun atanmadı.</p>
      ) : (
        <ul className="gj-kart flex flex-col divide-y divide-[var(--oda-kenar)] overflow-hidden">
          {rows.map((r) => (
            <li key={r.game.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <Link href={`/etkinlik/${slug}/juri/${r.game.id}`} className="min-w-0 font-bold hover:underline">
                {r.game.title} <span className="font-normal text-zinc-500">· {r.game.team.name}</span>
              </Link>
              <Rozet ton={r.status === "SUBMITTED" ? "yesil" : r.status === "DRAFT" ? "turuncu" : "gri"}>{r.status ? STATUS[r.status] : "Başlanmadı"}</Rozet>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
