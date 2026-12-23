import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CERTIFICATE_NUMBER_PATTERN } from "@/modules/certificates/rules";

export const metadata: Metadata = { title: "Belge doğrulama" };

export default function VerifySearchPage({ searchParams }: PageProps<"/belge-dogrula">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-semibold">Belge doğrulama</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Belgenin üzerindeki numarayı girin ya da QR kodu okutun.</p>
      <Suspense fallback={null}>
        <Search searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Search({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const raw = typeof query.numara === "string" ? query.numara.trim().toUpperCase() : "";
  if (raw && CERTIFICATE_NUMBER_PATTERN.test(raw)) redirect(`/belge-dogrula/${raw}`);
  return (
    <form method="get" className="flex flex-col gap-3">
      <label htmlFor="numara" className="text-sm font-medium">
        Belge numarası
      </label>
      <input id="numara" name="numara" defaultValue={raw} placeholder="GJ-2026-XXXX-XXXX" className="rounded-md border border-zinc-300 px-3 py-2 font-mono dark:border-zinc-700 dark:bg-zinc-900" />
      {raw && <p className="text-sm text-red-700">Numara GJ-YYYY-XXXX-XXXX biçiminde olmalı.</p>}
      <button type="submit" className="self-start rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
        Doğrula
      </button>
    </form>
  );
}
