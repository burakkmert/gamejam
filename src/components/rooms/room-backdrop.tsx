// Oda arka planı: sayfanın arkasında, ekranı kaplayan hareketli piksel oda.
// İçeriğin okunması için üstüne temaya göre koyulaşan bir perde (gradient) biner.
// Sayfa açılırken arka plan biraz yakından başlayıp yerine oturur: odaya girilmiş gibi.

import type { ReactNode } from "react";
import { renderPixels } from "@/components/pixel/render";
import { ARCHIVE_ROOM, ROOM_H, ROOM_W } from "./archive-room";
import "./rooms.css";

const ROOMS = {
  archive: { nodes: ARCHIVE_ROOM, className: "room-archive", label: "Arşiv kütüphanesi" },
} as const;

export type RoomId = keyof typeof ROOMS;

// Sahne değişmez; React öğeleri modül yüklenirken bir kez üretilir.
const RENDERED = Object.fromEntries(Object.entries(ROOMS).map(([id, room]) => [id, renderPixels(room.nodes, id)])) as Record<
  RoomId,
  ReactNode[]
>;

export function RoomBackdrop({ room }: { room: RoomId }) {
  return (
    <>
      {/* Giriş irisi: karanlıktan başlayıp ortadan açılır (bkz. rooms.css). */}
      <div aria-hidden className="room-iris" />
      <RoomScene room={room} />
    </>
  );
}

function RoomScene({ room }: { room: RoomId }) {
  return (
    <div aria-hidden className={`room-backdrop ${ROOMS[room].className} pointer-events-none fixed inset-0 -z-10 overflow-hidden`}>
      <svg
        viewBox={`0 0 ${ROOM_W} ${ROOM_H}`}
        preserveAspectRatio="xMidYMid slice"
        shapeRendering="crispEdges"
        className="h-full w-full"
      >
        {RENDERED[room]}
      </svg>
      {/* Okunabilirlik perdesi: üstte hafif, içeriğin olduğu ortada ve altta daha koyu. */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(247_246_253/0.35)_0%,rgb(247_246_253/0.72)_40%,rgb(247_246_253/0.86)_100%)] dark:bg-[linear-gradient(180deg,rgb(17_18_42/0.3)_0%,rgb(17_18_42/0.68)_40%,rgb(17_18_42/0.85)_100%)]" />
    </div>
  );
}
