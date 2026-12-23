"use client";

// Açık/koyu tema düğmesi. Tercih tarayıcıda saklanır; ilk boyamadan önce
// layout.tsx'teki THEME_SCRIPT sınıfı uygular, böylece sayfa yanıp sönmez.

import { useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY } from "./theme-key";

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
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Açık temaya geç" : "Koyu temaya geç"}
      title={dark ? "Açık temaya geç" : "Koyu temaya geç"}
      className="flex items-center gap-1 rounded-full border border-zinc-300 bg-white/60 p-1 text-zinc-500 transition-colors hover:border-zinc-400 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400 dark:hover:border-white/25"
    >
      <span className={`rounded-full p-1 ${dark ? "" : "bg-amber-100 text-amber-600"}`}>
        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden fill="currentColor">
          <circle cx="8" cy="8" r="3.2" />
          <path d="M8 0.8v2M8 13.2v2M0.8 8h2M13.2 8h2M2.9 2.9l1.4 1.4M11.7 11.7l1.4 1.4M2.9 13.1l1.4-1.4M11.7 4.3l1.4-1.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </span>
      <span className={`rounded-full p-1 ${dark ? "bg-violet-500/20 text-violet-200" : ""}`}>
        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden fill="currentColor">
          <path d="M10.9 1.2A6.8 6.8 0 1 0 14.8 11 5.6 5.6 0 0 1 10.9 1.2Z" />
        </svg>
      </span>
    </button>
  );
}
