import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/server";
import { listManagedEvents } from "@/modules/events/queries";
import { Loading, StatusBadge } from "./ui";

export const metadata: Metadata = { title: "Etkinlik yönetimi" };

export default function EventListPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 sm:px-6 py-10">
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  const events = await listManagedEvents(user);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/panel" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
            ← Panel
          </Link>
          <h1 className="font-display text-2xl sm:text-3xl">Etkinlik yönetimi</h1>
        </div>
        {user.isSystemAdmin && (
          <Link
            href="/yonetim/etkinlikler/yeni"
            className="gj-dugme text-sm"
          >
            Yeni etkinlik
          </Link>
        )}
      </div>

      {events.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Yönettiğiniz bir etkinlik yok.</p>
      ) : (
        <ul className="gj-kart divide-y divide-[var(--oda-kenar)] overflow-hidden">
          {events.map((e) => (
            <li key={e.id}>
              <Link
                href={`/yonetim/etkinlikler/${e.slug}`}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--oda-kart)]"
              >
                <div>
                  <p className="font-medium">{e.name}</p>
                  <p className="text-xs text-zinc-500">
                    {e.year} · /etkinlik/{e.slug}
                  </p>
                </div>
                <StatusBadge status={e.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
