"use client";

// Sayaç: sayı ekrana girerken sıfırdan hedefe doğru akar (yaklaşık 1,2 sn, yavaşlayarak durur).
// Ekran okuyucu yalnızca gerçek değeri okur; "hareketi azalt" tercihinde doğrudan değer gösterilir.

import { useEffect, useRef, useState } from "react";

export function CountUp({ value, delay = 0 }: { value: number; delay?: number }) {
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || value <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let timer = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 1200);
        setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    setShown(0);
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      seen.disconnect();
      timer = window.setTimeout(run, delay);
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [value, delay]);

  return (
    <span ref={ref} className="tabular-nums">
      <span aria-hidden>{shown.toLocaleString("tr-TR")}</span>
      <span className="sr-only">{value.toLocaleString("tr-TR")}</span>
    </span>
  );
}
