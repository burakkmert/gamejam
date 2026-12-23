import Link from "next/link";
import { Suspense } from "react";
import { loadManagedEvent } from "@/modules/events/guard";
import { StatusBadge } from "../ui";
import { NavTabs } from "./nav-tabs";

export default function EventAdminLayout({ children, params }: LayoutProps<"/yonetim/etkinlikler/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<div className="h-20" />}>
        <EventHeader params={params} />
      </Suspense>
      {children}
    </main>
  );
}

async function EventHeader({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, allowed } = await loadManagedEvent(slug);
  const publicHref = event.status === "DRAFT" ? `/etkinlik/${slug}?onizleme=1` : `/etkinlik/${slug}`;

  return (
    <header className="flex flex-col gap-3">
      <Link href="/yonetim/etkinlikler" className="text-sm text-zinc-500 hover:underline">
        ← Etkinlikler
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">{event.name}</h1>
          <StatusBadge status={event.status} />
        </div>
        <Link href={publicHref} className="text-sm font-medium hover:underline">
          Etkinlik sayfasını gör →
        </Link>
      </div>
      {allowed && <NavTabs slug={slug} />}
    </header>
  );
}
