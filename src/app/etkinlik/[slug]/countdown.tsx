"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    gün: Math.floor(total / 86400),
    saat: Math.floor((total % 86400) / 3600),
    dakika: Math.floor((total % 3600) / 60),
    saniye: total % 60,
  };
}

/** Hedef tarihe kalan süre. Sunucuda ilk çizimde kalan süre, sonra her saniye güncellenir. */
export function Countdown({ target, initialRemainingMs }: { target: string; initialRemainingMs: number }) {
  const [remaining, setRemaining] = useState(initialRemainingMs);

  useEffect(() => {
    const end = new Date(target).getTime();
    const timer = setInterval(() => setRemaining(end - Date.now()), 1000);
    return () => clearInterval(timer);
  }, [target]);

  const p = parts(remaining);
  return (
    <div className="flex gap-3" role="timer" aria-live="off">
      {Object.entries(p).map(([unit, value]) => (
        <div key={unit} className="flex min-w-16 flex-col items-center rounded-md bg-white/80 px-3 py-2 text-zinc-900">
          <span className="text-2xl font-semibold tabular-nums">{value}</span>
          <span className="text-xs">{unit}</span>
        </div>
      ))}
    </div>
  );
}
