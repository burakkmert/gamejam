import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSession } from "@/lib/auth/server";
import { formatDate } from "@/lib/datetime";
import { fileUrl } from "@/lib/storage/files";
import { CERTIFICATE_STATUS_LABELS, CERTIFICATE_TYPE_LABELS } from "@/modules/certificates/rules";
import { myCertificates } from "@/modules/certificates/service";

export const metadata: Metadata = { title: "Belgelerim" };

export default function MyCertificatesPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-semibold">Belgelerim</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const session = await getCurrentSession();
  if (!session) redirect("/giris");
  const items = await myCertificates(session.user.id);
  if (items.length === 0) return <p className="text-sm text-zinc-500">Henüz belgeniz yok.</p>;
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {items.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
          <div>
            <p className="font-medium">
              {CERTIFICATE_TYPE_LABELS[c.type]}
              {c.detail ? ` — ${c.detail}` : ""}
            </p>
            <p className="text-xs text-zinc-500">
              {c.event.name} ({c.event.year}) · {c.issuedAt ? formatDate(c.issuedAt) : CERTIFICATE_STATUS_LABELS[c.status]}
              {c.status === "REVOKED" ? " · İptal edildi" : ""}
            </p>
          </div>
          <div className="flex gap-3">
            {c.fileId && c.status === "ISSUED" && (
              <a href={fileUrl(c.fileId)} className="underline">
                PDF indir
              </a>
            )}
            <Link href={`/belge-dogrula/${c.number}`} className="underline">
              Doğrula
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
