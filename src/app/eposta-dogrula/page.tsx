import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { verifyEmailAction } from "./actions";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "E-posta doğrulama", referrer: "no-referrer" };

export default function VerifyEmailPage({ searchParams }: PageProps<"/eposta-dogrula">) {
  return (
    <AuthShell>
      <h1 className="text-2xl font-semibold">E-posta doğrulama</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
      <Link href="/panel" className="text-sm font-medium hover:underline">
        Panele git →
      </Link>
    </AuthShell>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/eposta-dogrula">["searchParams"] }) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !token) {
    return <p className="text-sm">Bağlantı eksik. Panelinizden yeni doğrulama bağlantısı isteyebilirsiniz.</p>;
  }
  // Doğrulama sayfa açılınca değil, düğmeye basınca yapılır: e-posta programlarının
  // bağlantıları önceden açması token'ı harcamaz.
  return (
    <ActionForm action={verifyEmailAction.bind(null, token)}>
      <p className="text-sm">Hesabınızı etkinleştirmek için düğmeye basın.</p>
      <SubmitButton pendingText="Doğrulanıyor…">E-postamı doğrula</SubmitButton>
    </ActionForm>
  );
}
