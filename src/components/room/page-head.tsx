// Öğrenci sayfalarının ortak başı. Sayfanın odadaki eşyasından küçük bir iz, eşyanın yeni adı ve
// "Odaya dön" bağlantısı; ardından sayfa başlığı. Etkinliğin kendi temasıyla çizilen sayfalarda
// (etkinlik ve arşiv sayfası) başlık temanın içinde kalır, burada yalnızca şerit (RoomTrail) kullanılır.

import type { CSSProperties, ReactNode } from "react";
import { RoomExit } from "@/components/rooms/room-exit";
import type { RoomZone } from "@/components/studio/room-return";
import { traceSrc, type TraceId } from "./geometry";
import "./page.css";

export const ZONE_PLACES: Record<RoomZone, { name: string; trace: TraceId }> = {
  arcade: { name: "Oyun Salonu", trace: "arcade" },
  jury: { name: "Kupa Odası", trace: "jury" },
  gallery: { name: "Anı Duvarı", trace: "gallery" },
  archive: { name: "Kayıtlı Oyunlar", trace: "archive" },
  program: { name: "Görev Haritası", trace: "program" },
  stage: { name: "Ana Sahne", trace: "tv" },
  desks: { name: "Oyuncu Paneli", trace: "tv" },
  account: { name: "Oyuncu Girişi", trace: "kid" },
};

export function traceStyle(trace: TraceId): CSSProperties {
  return {
    "--iz-gunduz": `url(${traceSrc(trace, "gunduz")})`,
    "--iz-gece": `url(${traceSrc(trace, "gece")})`,
  } as CSSProperties;
}

/** Eşya izi, odadaki adı ve "Odaya dön". `name` eşyanın adından farklı bir yer adı gerekiyorsa verilir. */
export function RoomTrail({ zone, name }: { zone: RoomZone; name?: string }) {
  const place = ZONE_PLACES[zone];
  return (
    <div className="oda-iz-serit">
      <span aria-hidden className="oda-iz" style={traceStyle(place.trace)} />
      <span className="oda-iz-ad">{name ?? place.name}</span>
      <RoomExit zone={zone} className="oda-sayfa-geri" />
    </div>
  );
}

export function RoomPageHead({
  zone,
  title,
  lead,
  name,
  children,
}: {
  zone: RoomZone;
  title: ReactNode;
  /** Başlığın altındaki kısa açıklama; eski ad gerekiyorsa burada geçer ("Galeri: …"). */
  lead?: ReactNode;
  name?: string;
  children?: ReactNode;
}) {
  return (
    <header className="oda-sayfa-bas">
      <RoomTrail zone={zone} name={name} />
      <h1 className="oda-sayfa-baslik">{title}</h1>
      {lead ? <p className="oda-alt">{lead}</p> : null}
      {children}
    </header>
  );
}
