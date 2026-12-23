"use client";

/** Tarayıcının yazdırma penceresini açar; oradan PDF olarak kaydedilebilir. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50 print:hidden dark:border-zinc-700 dark:hover:bg-zinc-900"
    >
      Yazdır / PDF
    </button>
  );
}
