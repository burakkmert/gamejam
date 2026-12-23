import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getEventBySlug } from "@/modules/events/queries";
import { mediaViewer, wallFeed } from "@/modules/gallery/service";
import { Wall } from "./wall";

export const metadata: Metadata = { title: "Canlı duvar" };

export default function WallPage({ params }: PageProps<"/etkinlik/[slug]/duvar">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-zinc-500">Yükleniyor…</p>}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event || event.status === "DRAFT") notFound();
  const initial = await wallFeed(event.id, await mediaViewer(event.id));
  return <Wall slug={slug} eventName={event.name} initial={initial} />;
}
