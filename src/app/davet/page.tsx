import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { findInvitation, INVALID_INVITE } from "@/modules/applications/selection-service";
import { respondAction } from "./actions";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Katılım daveti", referrer: "no-referrer" };

export default function InvitationPage({ searchParams }: PageProps<"/davet">) {
  return (
    <AuthShell>
      <h1 className="text-2xl font-semibold">Katılım daveti</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
      <Link href="/panel" className="text-sm font-medium hover:underline">
        Panele git →
      </Link>
    </AuthShell>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/davet">["searchParams"] }) {
  const { token } = await searchParams;
  const invitation = typeof token === "string" && token ? await findInvitation(token) : null;
  if (!invitation || typeof token !== "string") return <p className="text-sm">{INVALID_INVITE}</p>;

  return (
    <div className="flex flex-col gap-4">
      <p>
        <strong>{invitation.event.name}</strong> etkinliğine kabul edildiniz. Katılıp katılmayacağınızı{" "}
        {invitation.inviteExpiresAt ? <strong>{formatDateTime(invitation.inviteExpiresAt)}</strong> : "son tarihe"} kadar bildirin.
      </p>
      <div className="flex flex-wrap gap-3">
        <ActionForm action={respondAction.bind(null, token, true)}>
          <SubmitButton pendingText="Kaydediliyor…">Katılıyorum</SubmitButton>
        </ActionForm>
        <ActionForm action={respondAction.bind(null, token, false)}>
          <SubmitButton variant="danger" pendingText="Kaydediliyor…" confirm="Daveti reddedersiniz; yeriniz sıradaki yedek adaya verilir. Bu karar geri alınamaz.">
            Katılamıyorum
          </SubmitButton>
        </ActionForm>
      </div>
      <p className="text-xs text-zinc-500">Bu bağlantı yalnızca bir kez kullanılabilir.</p>
    </div>
  );
}
