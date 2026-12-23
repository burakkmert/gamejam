"use client";

// Üst menüdeki küçük geri sayım: "02 GÜN : 14 SAAT : 45 DK".
// Dakika hassasiyetinde yeterli olduğu için her 15 saniyede bir güncellenir.

import { useEffect, useState } from "react";

function split(ms: number) {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  return {
    days: Math.floor(totalMinutes / 1440),
    hours: Math.floor((totalMinutes % 1440) / 60),
    minutes: totalMinutes % 60,
  };
}

const two = (n: number) => String(n).padStart(2, "0");

export function CountdownPill({
  target,
  label,
  initialRemainingMs,
}: {
  target: string;
  label: string;
  initialRemainingMs: number;
}) {
  const [remaining, setRemaining] = useState(initialRemainingMs);

  useEffect(() => {
    const end = new Date(target).getTime();
    const timer = setInterval(() => setRemaining(end - Date.now()), 15000);
    return () => clearInterval(timer);
  }, [target]);

  const { days, hours, minutes } = split(remaining);
  const spoken = `${label}: ${days} gün ${hours} saat ${minutes} dakika`;

  return (
    <div
      role="timer"
      aria-label={spoken}
      title={label}
      className="font-pixel flex items-baseline gap-1 whitespace-nowrap rounded-md border border-zinc-300 bg-white/60 px-2.5 py-1 text-[11px] uppercase tracking-wide text-zinc-500 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400"
    >
      <span aria-hidden className="font-sans text-[15px] font-semibold leading-none text-lime-700 tabular-nums dark:text-lime-300">
        {two(days)}
      </span>
      <span aria-hidden>gün :</span>
      <span aria-hidden className="font-sans text-[15px] font-semibold leading-none text-lime-700 tabular-nums dark:text-lime-300">
        {two(hours)}
      </span>
      <span aria-hidden>saat :</span>
      <span aria-hidden className="font-sans text-[15px] font-semibold leading-none text-lime-700 tabular-nums dark:text-lime-300">
        {two(minutes)}
      </span>
      <span aria-hidden>dk</span>
    </div>
  );
}
