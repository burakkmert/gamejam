// Yönetim ve jüri sayfalarında ortak kullanılan küçük sunucu bileşenleri. Öğrenci sayfalarıyla aynı renk ve
// yazı tipi (gj-kart, gj-dugme, Archivo başlık), ama sade: eşya izi, karakter, ses ve hareket yok.

import Link from "next/link";
import type { ReactNode } from "react";
import type { EventStatus } from "@/generated/prisma/client";
import { STATUS_LABELS } from "@/modules/events/status";

/**
 * Bölüm kutusu. `vurgu` dikkat isteyen bölümler içindir (bekleyen istekler, davet formu): turuncu ya da mor
 * kenar ve sol şerit; içerik yoğunluğu aynı kalır.
 */
export function Section({
  title,
  description,
  children,
  vurgu,
  id,
}: {
  title: ReactNode;
  description?: string;
  children: ReactNode;
  vurgu?: "turuncu" | "mor";
  id?: string;
}) {
  const accent =
    vurgu === "turuncu"
      ? "border-l-8 !border-turuncu"
      : vurgu === "mor"
        ? "border-l-8 !border-mor"
        : "";
  const headingId = id ? `${id}-baslik` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={`gj-kart flex min-w-0 flex-col gap-4 p-4 sm:p-5 ${accent}`}>
      <div>
        <h2 id={headingId} className="flex flex-wrap items-center gap-2 text-lg font-extrabold">
          {title}
        </h2>
        {description && <p className="text-sm text-zinc-600 dark:text-zinc-400">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export type RozetTon = "turuncu" | "mor" | "kirmizi" | "yesil" | "gri";

const ROZET: Record<RozetTon, string> = {
  turuncu: "border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-300 dark:bg-amber-400/20 dark:text-amber-100",
  mor: "border-violet-400 bg-violet-100 text-violet-900 dark:border-violet-300 dark:bg-violet-400/20 dark:text-violet-100",
  kirmizi: "border-red-300 bg-red-100 text-red-900 dark:border-red-300 dark:bg-red-400/20 dark:text-red-100",
  yesil: "border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-300 dark:bg-emerald-400/20 dark:text-emerald-100",
  gri: "border-[var(--oda-kenar)] bg-[var(--oda-kart)] text-[var(--oda-metin)]",
};

/** Durum rozeti. `nokta` dikkat isteyen durumları (davet ve onay bekliyor) önündeki noktayla ayırır. */
export function Rozet({ ton, nokta, children }: { ton: RozetTon; nokta?: boolean; children: ReactNode }) {
  return (
    <span className={`gj-cip ${ROZET[ton]}`}>
      {nokta && <span aria-hidden className="size-2 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/** Yönetim sayfasının başı: geri bağlantısı, Archivo başlık, isteğe bağlı açıklama ve sağda işlemler. */
export function AdminHead({
  back,
  title,
  lead,
  actions,
}: {
  back?: { href: string; label: string };
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      {back && (
        <Link href={back.href} className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display min-w-0 text-2xl break-words sm:text-3xl">{title}</h1>
        {actions}
      </div>
      {lead && <p className="max-w-[70ch] text-sm text-zinc-600 dark:text-zinc-400">{lead}</p>}
    </div>
  );
}

export function NoAccess() {
  return <p className="gj-kart px-4 py-3 text-sm">Bu sayfayı görüntüleme yetkiniz yok.</p>;
}

export function ReadOnlyNotice({ archived }: { archived: boolean }) {
  return (
    <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
      {archived
        ? "Bu etkinlik arşivlendi; bilgiler yalnızca görüntülenebilir."
        : "Bu bölümü değiştirme yetkiniz yok; yalnızca görüntüleyebilirsiniz."}
    </p>
  );
}

const STATUS_TONES: Record<EventStatus, RozetTon> = {
  DRAFT: "gri",
  PUBLISHED: "yesil",
  ARCHIVED: "turuncu",
};

export function StatusBadge({ status }: { status: EventStatus }) {
  return <Rozet ton={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Rozet>;
}

export function Loading() {
  return <p className="text-sm text-zinc-500">Yükleniyor…</p>;
}
