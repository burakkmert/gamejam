"use client";

// Odadan çıkış. Oda açıldığında hangi odada olunduğu oturuma yazılır; ana sayfaya dönülünce
// (bu bağlantıyla, menüden ya da tarayıcının geri tuşuyla) stüdyo o odadan geriye doğru uzaklaşır.
// Bu bağlantıyla çıkılırsa önce oda geri çekilir ve iris kapanır, sonra stüdyo açılır.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { RETURN_KEY, type RoomZone } from "@/components/studio/room-return";

export const LEAVE_MS = 520;

export function RoomExit({ zone, className }: { zone: RoomZone; className?: string }) {
  const router = useRouter();

  useEffect(() => {
    try {
      sessionStorage.setItem(RETURN_KEY, zone);
    } catch {
      // Oturum deposu kapalıysa dönüş animasyonu yapılmaz; gezinme etkilenmez.
    }
    router.prefetch("/");
    return () => document.documentElement.classList.remove("room-leaving");
  }, [zone, router]);

  function onClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    document.documentElement.classList.add("room-leaving");
    window.setTimeout(() => router.push("/"), LEAVE_MS);
  }

  return (
    <Link href="/" onClick={onClick} className={className}>
      <span aria-hidden>←</span> Stüdyoya dön
    </Link>
  );
}
