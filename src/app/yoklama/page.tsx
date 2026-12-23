import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { checkInAction } from "./actions";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Yoklama", referrer: "no-referrer" };

export default function CheckInPage({ searchParams }: PageProps<"/yoklama">) {
  return (
    <AuthShell>
      <h1 className="text-2xl font-semibold">Yoklama</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
      <Link href="/panel" className="text-sm font-medium hover:underline">
        Panele git →
      </Link>
    </AuthShell>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/yoklama">["searchParams"] }) {
  const { t } = await searchParams;
  const user = await requireUser();
  if (typeof t !== "string" || !t) return <p className="text-sm">QR kodu okunamadı. Ekrandaki kodu tekrar okutun.</p>;
  return (
    <ActionForm action={checkInAction.bind(null, t)}>
      <p className="text-sm">
        {user.name}, bu oturuma katıldığınızı kaydetmek için düğmeye basın. Kod yaklaşık bir dakika geçerlidir.
      </p>
      <SubmitButton pendingText="Kaydediliyor…">Yoklamaya katıl</SubmitButton>
    </ActionForm>
  );
}
