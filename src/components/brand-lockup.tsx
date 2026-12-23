// Ortak logo: Balıkesir Üniversitesi amblemi ve platformun piksel oyun kolu yan yana, arada ince çizgi.
// Üniversite amblemi kurumsal kimliğe uygun olarak değiştirilmeden, kendi renkleri ve oranıyla kullanılır.

import Image from "next/image";
import { BrandMark } from "./brand-mark";

const SIZES = {
  sm: { seal: 34, mark: "h-7 w-9", line: "h-7", gap: "gap-2" },
  lg: { seal: 88, mark: "h-16 w-20", line: "h-16", gap: "gap-4" },
} as const;

export function BrandLockup({ size = "sm", className = "" }: { size?: keyof typeof SIZES; className?: string }) {
  const s = SIZES[size];
  return (
    <span className={`flex shrink-0 items-center ${s.gap} ${className}`}>
      <Image
        src={size === "sm" ? "/brand/baun-logo-96.png" : "/brand/baun-logo.png"}
        width={s.seal}
        height={s.seal}
        alt="Balıkesir Üniversitesi"
        className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.25)]"
        priority={size === "sm"}
      />
      <span aria-hidden className={`${s.line} w-px bg-zinc-300 dark:bg-white/20`} />
      <BrandMark className={s.mark} />
    </span>
  );
}
