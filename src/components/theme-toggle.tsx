"use client";

// Açık/koyu tema düğmesi. Tercih tarayıcıda saklanır; ilk boyamadan önce
// layout.tsx'teki THEME_SCRIPT sınıfı uygular, böylece sayfa yanıp sönmez.

import { useSyncExternalStore } from "react";
import { pixelPath } from "./cassettes";
import { THEME_STORAGE_KEY } from "./theme-key";

const SUN = "M3 0h2v1H3zM3 7h2v1H3zM0 3h1v2H0zM7 3h1v2H7zM1 1h1v1H1zM6 1h1v1H6zM1 6h1v1H1zM6 6h1v1H6zM3 2h2v1h1v2H5v1H3V5H2V3h1z";
const MOON = pixelPath(["..###...", ".##.....", "##......", "##......", "##......", "###...#.", ".######.", "..####.."]);

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const isDark = () => document.documentElement.classList.contains("dark");

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);

  function toggle() {
    const next = !isDark();
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Gizli sekme gibi depolamanın kapalı olduğu durumlarda tercih yalnızca bu sayfada geçerli olur.
    }
  }

  return (
    // Konsolun yanındaki sürgülü anahtar (console-bar.css). Sürgünün yerini CSS .dark sınıfından alır.
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Açık temaya geç" : "Koyu temaya geç"}
      title={dark ? "Açık temaya geç" : "Koyu temaya geç"}
      className="kb-tema"
    >
      <i aria-hidden />
      <svg viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden>
        <path d={SUN} />
      </svg>
      <svg viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden>
        <path d={MOON} />
      </svg>
    </button>
  );
}
