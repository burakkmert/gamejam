// Oda sahnesinin sunucu tarafı: veriyi okur, istemci sahnesine sade nesne olarak verir.
// Telefonda sahnenin altında yedi oda kartı da durur (doğrudan sayfaya giden bağlantılar);
// JavaScript kapalıyken bölgeler aynı adreslere gider.

import { connection } from "next/server";
import type { StudioZoneLink } from "@/components/site-links";
import { loadRoomData, type PhasePreview } from "./room-data";
import { RoomScene } from "./room-scene";
import "./room.css";

export async function RoomSection({ preview }: { preview: Promise<PhasePreview> }) {
  await connection();
  const data = await loadRoomData(await preview);
  return (
    <>
      <RoomScene data={data} />
      {/* JavaScript kapalıyken oda kamerası çalışmaz; bölgeler kart olarak her ekranda gösterilir. */}
      <noscript>
        <style>{".oda{display:none}.oda-kartlar{display:grid!important}"}</style>
      </noscript>
      <RoomCards zones={data.zones} />
    </>
  );
}

/** Veri gelene kadar odanın yerini tutan boş kutu (düzen kaymaz). */
export function RoomPlaceholder() {
  return <div aria-hidden className="oda-view oda-yer" />;
}

function RoomCards({ zones }: { zones: StudioZoneLink[] }) {
  return (
    <ul aria-label="Oda bölümleri" className="oda-kartlar reveal-group mx-auto grid w-full max-w-7xl grid-cols-2 gap-2.5 px-4 pt-4 sm:px-6 md:hidden">
      {zones.map((z, i) => (
        <li key={z.id} className={i === zones.length - 1 && zones.length % 2 ? "col-span-2" : undefined}>
          <a
            href={z.href}
            data-room={z.id}
            className="room-card flex h-full items-center gap-3 rounded-xl border border-zinc-200/80 bg-white/85 p-3 shadow-[0_12px_30px_-22px_rgba(20,20,40,0.7)] active:scale-[0.97] dark:border-white/10 dark:bg-zinc-950/75"
          >
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-lime-300/25 text-xl ring-1 ring-lime-500/30 dark:bg-lime-300/10 dark:ring-lime-300/25">
              {z.icon}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold leading-tight text-zinc-900 dark:text-white">
                {z.short}
                {z.requiresLogin && <span className="sr-only"> (giriş gerekir)</span>}
              </span>
              <span className="truncate text-xs text-zinc-600 dark:text-zinc-400">{z.blurb}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
