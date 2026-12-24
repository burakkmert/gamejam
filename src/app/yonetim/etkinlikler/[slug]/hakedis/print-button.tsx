"use client";

/** Tarayıcının yazdırma penceresini açar; oradan PDF olarak kaydedilebilir. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="gj-dugme-cizgi text-sm print:hidden"
    >
      Yazdır / PDF
    </button>
  );
}
