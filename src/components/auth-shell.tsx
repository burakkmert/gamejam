// Giriş, kayıt, şifre ve davet gibi kısa form sayfalarının ortak çerçevesi.
// Arkada ana sayfadaki kampüs manzarası; solda karşılama paneli, sağda cam kart içinde form.
// Dar ekranda karşılama paneli kısalır ve formun üstüne geçer.

import type { ReactNode } from "react";
import { BrandLockup } from "./brand-lockup";
import { CampusBackdrop } from "./studio/campus-scene";

const PERKS = [
  { title: "Başvur, takımını bul", text: "Programcı ve tasarımcı kontenjanlarıyla başvuru, dengeli takım eşleştirme." },
  { title: "Eğitimlere katıl", text: "Kamp takvimi, materyaller ve QR kodlu yoklama tek yerde." },
  { title: "Oyununu yayınla", text: "HTML5 oyunun vitrinde oynanır; jüri puanı, ödül ve doğrulanabilir sertifika." },
];

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <>
      <CampusBackdrop />
      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-12 lg:py-16">
        <section aria-label="BAÜN Game Jam" className="flex flex-col gap-5 text-center lg:text-left">
          <BrandLockup size="lg" className="mx-auto hidden lg:mx-0 lg:flex" />
          <div className="flex flex-col gap-2">
            <p className="font-pixel text-xs text-lime-800 dark:text-lime-300">Balıkesir Üniversitesi · Bilgisayar Mühendisliği</p>
            <p className="font-display text-4xl font-semibold uppercase leading-none tracking-wide text-zinc-900 sm:text-5xl dark:text-white">
              Stüdyoya <span className="text-lime-700 dark:text-lime-300">hoş geldin</span>
            </p>
            <p className="mx-auto max-w-md text-zinc-700 lg:mx-0 dark:text-zinc-300">
              Oyun geliştirme kampı ve game jam’in bütün adımları tek hesapta.
            </p>
          </div>
          <ul className="hidden flex-col gap-3 lg:flex">
            {PERKS.map((p, i) => (
              <li
                key={p.title}
                className="flex gap-3 rounded-xl border border-zinc-200/80 bg-white/70 p-3 backdrop-blur-md dark:border-white/10 dark:bg-zinc-950/60"
              >
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-md bg-lime-300 font-display text-sm font-semibold text-zinc-950">
                  {i + 1}
                </span>
                <span className="flex flex-col">
                  <span className="font-semibold">{p.title}</span>
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <div className="flex w-full flex-col gap-6 rounded-2xl border border-zinc-200/80 bg-white/90 p-6 shadow-[0_30px_70px_-35px_rgba(20,20,40,0.65)] backdrop-blur-md sm:p-8 dark:border-white/10 dark:bg-zinc-950/85">
          {children}
        </div>
      </main>
    </>
  );
}
