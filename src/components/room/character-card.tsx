"use client";

// Başvuru formunun yanındaki karakter kartı (demodaki "Karakterini yarat"). Yalnızca süstür: formu
// okur, hiçbir alan eklemez ve sunucuya bir şey göndermez. Ad, kategori ve doldurulan zorunlu alan
// sayısı kartı değiştirir; kutlama yalnızca sunucu başvuruyu kabul edip başarı mesajı göründüğünde oynar.

import { useEffect, useRef, useState, type ReactNode } from "react";

type Pose = "idle" | "steer" | "joy" | "wow";

const CATEGORY_LOOK: Record<string, { pose: Pose; tone: string; line: string }> = {
  PROGRAMMER: { pose: "steer", tone: "programci", line: "Fikirleri çalışan oyuna çevirir." },
  DESIGNER: { pose: "joy", tone: "tasarimci", line: "Dünyaları çizer, karaktere can verir." },
};

type Snapshot = { name: string; category: string; filled: number; accepted: boolean };

function isFilled(el: Element | RadioNodeList | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement) {
    if (el.type === "file") return (el.files?.length ?? 0) > 0;
    if (el.type === "checkbox") return el.checked;
    return el.value.trim() !== "";
  }
  if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) return el.value.trim() !== "";
  return false;
}

function read(form: HTMLFormElement, required: string[]): Snapshot {
  const value = (name: string) => {
    const el = form.elements.namedItem(name);
    return el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value.trim() : "";
  };
  return {
    name: value("fullName"),
    category: value("category"),
    filled: required.filter((name) => isFilled(form.elements.namedItem(name))).length,
    // ActionForm başarıyı role="status" ile, hatayı role="alert" ile gösterir.
    accepted: form.querySelector('[role="status"]') !== null,
  };
}

export function CharacterCardForm({
  required,
  categoryLabels,
  children,
}: {
  /** Kartın saydığı zorunlu alanların name değerleri. */
  required: string[];
  categoryLabels: Record<string, string>;
  children: ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [snap, setSnap] = useState<Snapshot>({ name: "", category: "", filled: 0, accepted: false });
  const requiredKey = required.join("|");

  useEffect(() => {
    const form = wrapRef.current?.querySelector("form");
    if (!form) return;
    const names = requiredKey ? requiredKey.split("|") : [];
    const update = () => setSnap(read(form, names));
    update();
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    const observer = new MutationObserver(update);
    observer.observe(form, { childList: true, subtree: true });
    return () => {
      form.removeEventListener("input", update);
      form.removeEventListener("change", update);
      observer.disconnect();
    };
  }, [requiredKey]);

  const total = required.length;
  const look = CATEGORY_LOOK[snap.category];
  const pose: Pose = snap.accepted ? "wow" : (look?.pose ?? "idle");
  const percent = total === 0 ? 100 : Math.round((snap.filled / total) * 100);
  const role = categoryLabels[snap.category];

  return (
    <div ref={wrapRef} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <aside className="oda-karakter lg:sticky lg:top-24 lg:order-2" data-ton={look?.tone ?? "bos"} data-kutlama={snap.accepted || undefined}>
        <div aria-hidden className="oda-karakter-poz">
          {/* eslint-disable-next-line @next/next/no-img-element -- projedeki saydam poz görseli, yalnızca süs */}
          <img src={`/room/${pose}.webp`} alt="" />
          <em>Seviye {1 + snap.filled}</em>
        </div>
        <div className="oda-karakter-bilgi">
          <p aria-hidden className="oda-karakter-baslik">
            {snap.accepted ? "Oyuna hazırsın!" : "Karakterini yarat"}
          </p>
          <p aria-hidden className="oda-karakter-ad">{snap.name || "Yeni oyuncu"}</p>
          <p aria-hidden className="text-sm text-[var(--oda-ikincil)]">
            {role ? `${role}. ${look?.line ?? ""}` : "Kategorini seçince karakterin şekillenir."}
          </p>
          <div aria-hidden className="oda-karakter-cubuk">
            <i style={{ width: `${percent}%` }} />
          </div>
          <p aria-hidden className="text-xs font-bold text-[var(--oda-ikincil)] tabular-nums">
            {snap.filled} / {total} zorunlu alan
          </p>
          <p className="sr-only" aria-live="polite">
            {snap.accepted ? "Başvuru alındı." : `Karakter kartı: ${total} zorunlu alanın ${snap.filled} tanesi dolu.`}
          </p>
        </div>
      </aside>
      <div className="min-w-0 lg:order-1">{children}</div>
    </div>
  );
}
