import type { Metadata } from "next";
import { Suspense } from "react";
import { formatDateTime } from "@/lib/datetime";
import { alreadyAnsweredMessage, findInvitation, INVALID_INVITE } from "@/modules/applications/selection-service";
import { respondAction } from "./actions";
import { InviteResponse, PanelLink } from "./invite-response";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Katılım daveti", referrer: "no-referrer" };

export default function InvitationPage({ searchParams }: PageProps<"/davet">) {
  return (
    <AuthShell>
      <h1 className="text-2xl font-semibold">Katılım daveti</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/davet">["searchParams"] }) {
  const { token } = await searchParams;
  const invitation = typeof token === "string" && token ? await findInvitation(token) : ({ state: "invalid" } as const);

  if (invitation.state !== "open" || typeof token !== "string") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm" role="status">
          {invitation.state === "answered" ? alreadyAnsweredMessage(invitation.eventName, invitation.accepted) : INVALID_INVITE}
        </p>
        <PanelLink />
      </div>
    );
  }

  return (
    <InviteResponse
      action={respondAction.bind(null, token)}
      deadline={
        <p>
          <strong>{invitation.eventName}</strong> etkinliğine kabul edildiniz. Katılıp katılmayacağınızı{" "}
          {invitation.expiresAt ? <strong>{formatDateTime(invitation.expiresAt)}</strong> : "son tarihe"} kadar bildirin.
        </p>
      }
    />
  );
}
