// Herkese açık belge doğrulama. İptal edilen belge "geçersiz" görünür (kabul testi 22).
// Yalnızca ad, etkinlik ve belge bilgisi gösterilir; başka kişisel veri yoktur.

import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatDate } from "@/lib/datetime";
import { CERTIFICATE_NUMBER_PATTERN, CERTIFICATE_TYPE_LABELS, verificationResult } from "@/modules/certificates/rules";
import { findForVerification } from "@/modules/certificates/service";

export const metadata: Metadata = { title: "Belge doğrulama", robots: { index: false } };

export default function VerifyPage({ params }: PageProps<"/belge-dogrula/[numara]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-6 py-10">
      <Link href="/belge-dogrula" className="text-sm text-zinc-500 hover:underline">
        ← Başka belge doğrula
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Kontrol ediliyor…</p>}>
        <Result params={params} />
      </Suspense>
    </main>
  );
}

async function Result({ params }: { params: Promise<{ numara: string }> }) {
  const { numara } = await params;
  await connection();
  const number = decodeURIComponent(numara).toUpperCase();
  const certificate = CERTIFICATE_NUMBER_PATTERN.test(number) ? await findForVerification(number) : null;
  if (!certificate) {
    return (
      <section className="rounded-lg border-2 border-red-300 bg-red-50 p-6 text-red-900">
        <p className="text-xl font-bold">BELGE BULUNAMADI</p>
        <p className="mt-1 text-sm">Bu numarayla düzenlenmiş bir belge yok.</p>
      </section>
    );
  }
  const result = verificationResult(certificate.status);
  return (
    <section
      className={`flex flex-col gap-3 rounded-lg border-2 p-6 ${result.valid ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-red-300 bg-red-50 text-red-950"}`}
    >
      <p className="text-2xl font-bold">{result.label}</p>
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="text-xs opacity-70">Belge no</dt>
          <dd className="font-mono">{certificate.number}</dd>
        </div>
        <div>
          <dt className="text-xs opacity-70">Ad soyad</dt>
          <dd className="font-medium">{certificate.user.name}</dd>
        </div>
        <div>
          <dt className="text-xs opacity-70">Belge</dt>
          <dd>
            {CERTIFICATE_TYPE_LABELS[certificate.type]}
            {certificate.detail ? ` — ${certificate.detail}` : ""}
          </dd>
        </div>
        <div>
          <dt className="text-xs opacity-70">Etkinlik</dt>
          <dd>
            {certificate.event.name} ({certificate.event.year})
          </dd>
        </div>
        {certificate.issuedAt && (
          <div>
            <dt className="text-xs opacity-70">Düzenlenme</dt>
            <dd>{formatDate(certificate.issuedAt)}</dd>
          </div>
        )}
        {certificate.revokedAt && (
          <div>
            <dt className="text-xs opacity-70">İptal</dt>
            <dd>{formatDate(certificate.revokedAt)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
