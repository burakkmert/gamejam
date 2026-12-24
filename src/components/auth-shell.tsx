// Giriş, kayıt, şifre ve davet gibi kısa form sayfalarının ortak çerçevesi: odadaki "Oyuncu Girişi".
// Geniş ekranda solda oyuncu kartı (odadaki çocuk) ve karşılama, sağda panel içinde form.
// Dar ekranda kart gizlenir, karşılama kısalır ve formun üstüne geçer.

import type { ReactNode } from "react";
import { traceStyle } from "./room/page-head";
import "./room/page.css";

const PERKS = [
  { title: "Oyuna katıl, takımını bul", text: "Programcı ve tasarımcı kontenjanlarıyla başvuru, dengeli takım eşleştirme." },
  { title: "Görev Haritası'nı izle", text: "Kamp takvimi, materyaller ve QR kodlu yoklama tek yerde." },
  { title: "Oyununu Oyun Salonu'na koy", text: "HTML5 oyunun salonda oynanır; jüri puanı, kupa ve doğrulanabilir sertifika." },
];

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:gap-12 lg:py-14">
      <section aria-label="BAÜN Game Jam" className="flex flex-col gap-5 text-center lg:text-left">
        <div aria-hidden className="oda-portre hidden lg:block" style={traceStyle("kid")}>
          <em>Oyuncu 1</em>
        </div>
        <div className="flex flex-col gap-2">
          <p className="font-pixel text-xs text-zinc-600 dark:text-zinc-400">Balıkesir Üniversitesi · Bilgisayar Mühendisliği</p>
          <p className="font-display text-4xl leading-none text-zinc-900 sm:text-5xl dark:text-white">
            Odaya <span className="text-mor dark:text-lime-300">hoş geldin</span>
          </p>
          <p className="mx-auto max-w-md text-zinc-700 lg:mx-0 dark:text-zinc-300">
            Oyun geliştirme kampı ve game jam’in bütün adımları tek hesapta.
          </p>
        </div>
        <ul className="hidden flex-col gap-3 lg:flex">
          {PERKS.map((p, i) => (
            <li key={p.title} className="gj-kart flex gap-3 p-3">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-lime-300 font-display text-sm text-ink">
                {i + 1}
              </span>
              <span className="flex flex-col">
                <span className="font-bold">{p.title}</span>
                <span className="text-sm text-zinc-600 dark:text-zinc-400">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="gj-yuzey flex w-full flex-col gap-6 p-6 sm:p-8">{children}</div>
    </main>
  );
}
