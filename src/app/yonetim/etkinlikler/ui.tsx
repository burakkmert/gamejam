// Yönetim sayfalarında ortak kullanılan küçük sunucu bileşenleri.

import type { ReactNode } from "react";
import type { EventStatus } from "@/generated/prisma/client";
import { STATUS_LABELS } from "@/modules/events/status";

export function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
      <div>
        <h2 className="text-lg font-medium">{title}</h2>
        {description && <p className="text-sm text-zinc-600 dark:text-zinc-400">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export function NoAccess() {
  return (
    <p className="rounded-md border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
      Bu sayfayı görüntüleme yetkiniz yok.
    </p>
  );
}

export function ReadOnlyNotice({ archived }: { archived: boolean }) {
  return (
    <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {archived
        ? "Bu etkinlik arşivlendi; bilgiler yalnızca görüntülenebilir."
        : "Bu bölümü değiştirme yetkiniz yok; yalnızca görüntüleyebilirsiniz."}
    </p>
  );
}

const STATUS_STYLES: Record<EventStatus, string> = {
  DRAFT: "bg-zinc-100 text-zinc-800",
  PUBLISHED: "bg-emerald-100 text-emerald-900",
  ARCHIVED: "bg-amber-100 text-amber-900",
};

export function StatusBadge({ status }: { status: EventStatus }) {
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>{STATUS_LABELS[status]}</span>
  );
}

export function Loading() {
  return <p className="text-sm text-zinc-500">Yükleniyor…</p>;
}
