// Bulunamayan sayfa. Yetkisi olmayan kullanıcıya da bu sayfa gösterilir: kaydın var olup olmadığı sızmaz.

import Link from "next/link";
import { CampusBackdrop } from "@/components/studio/campus-scene";

export default function NotFound() {
  return (
    <>
      <CampusBackdrop />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-6 px-4 py-16 text-center">
        <div className="flex w-full flex-col items-center gap-4 rounded-2xl border border-zinc-200/80 bg-white/90 p-8 shadow-[0_30px_70px_-35px_rgba(20,20,40,0.65)] backdrop-blur-md dark:border-white/10 dark:bg-zinc-950/85">
          <p aria-hidden className="font-pixel text-6xl text-lime-700 dark:text-lime-300">
            404
          </p>
          <h1 className="font-display text-2xl font-semibold uppercase tracking-wide">Sayfa bulunamadı</h1>
          <p className="text-zinc-700 dark:text-zinc-300">
            Aradığınız sayfa taşınmış, kaldırılmış ya da bu sayfayı görme yetkiniz yok. Giriş yapmadıysanız giriş yapıp tekrar deneyin.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/" className="rounded-md bg-lime-300 px-4 py-2 font-semibold text-zinc-950 hover:bg-lime-200">
              Stüdyoya dön
            </Link>
            <Link href="/giris" className="rounded-md border border-zinc-300 px-4 py-2 font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-white/5">
              Giriş yap
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
