import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { RoomPageHead } from "@/components/room/page-head";
import { INVALID_INVITE_LINK } from "@/modules/accounts/invite-rules";
import { inviteLinkIsUsable } from "@/modules/accounts/invite";
import { AcceptInviteForm } from "./accept-invite-form";

export const metadata: Metadata = {
  title: "Hesabını aç",
  // Adresteki token başka sitelere "Referer" başlığıyla sızmasın.
  referrer: "no-referrer",
};

/** Davet e-postasındaki bağlantı buraya gelir: kişi şifresini belirler, sonra giriş yapar. */
export default function AcceptInvitePage({ searchParams }: PageProps<"/hesap-ac">) {
  return (
    <AuthShell>
      <RoomPageHead zone="account" title="Hesabını aç" lead="Organizasyon ekibi sizi davet etti. Şifrenizi belirleyin; sonra giriş yapabilirsiniz." />
      <Suspense fallback={<p className="text-zinc-500">Yükleniyor…</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/hesap-ac">["searchParams"] }) {
  // Bağlantının geçerliliği her istekte, o anki saate göre denetlenir.
  await connection();
  const { token } = await searchParams;
  if (typeof token !== "string" || token.length === 0 || !(await inviteLinkIsUsable(token))) {
    return (
      <p role="alert" className="text-sm">
        {INVALID_INVITE_LINK}
      </p>
    );
  }
  return <AcceptInviteForm token={token} />;
}
