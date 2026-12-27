import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { RoomPageHead } from "@/components/room/page-head";
import { getCurrentSession } from "@/lib/auth/server";
import { loadVerificationScreen } from "@/modules/accounts/verify-email-change";
import { UnreachableMail } from "./unreachable-mail";
import { MAIL_DELIVERY_TIP, mailSenderAddress } from "@/lib/mail/status";

export const metadata: Metadata = { title: "E-postanızı doğrulayın" };

// Kayıttan hemen sonra ve doğrulanmamış hesapla girişte açılan ekran (bütün rollerde).
export default function VerificationPendingPage() {
  return (
    <AuthShell>
      <RoomPageHead zone="account" title="E-postanızı doğrulayın" lead="Hesabınız açıldı. Son adım e-posta doğrulaması." />
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content />
      </Suspense>
      <Link href="/panel" className="text-sm font-medium hover:underline">
        Panele git →
      </Link>
    </AuthShell>
  );
}

async function Content() {
  const current = await getCurrentSession();
  if (!current) redirect("/giris");
  if (current.user.mustChangePassword) redirect("/sifre-degistir");
  const screen = await loadVerificationScreen(current.user.id, current.session.id);
  if (screen.verified) redirect("/panel");
  const sender = mailSenderAddress();

  return (
    <>
      <div className="flex flex-col gap-2 text-sm">
        {sender ? (
          <>
            <p>
              Doğrulama bağlantısını <strong className="break-all">{screen.email}</strong> adresine gönderdik. Bağlantı 24 saat geçerlidir;
              e-postanızdaki bağlantıyı açıp &ldquo;E-postamı doğrula&rdquo; düğmesine basın.
            </p>
            <p>
              Gönderen: <strong className="break-all">{sender}</strong> (Game Jam Platformu)
            </p>
            <p role="note" className="rounded-xl border border-sky-300 bg-sky-50 p-3 text-sky-950">
              {MAIL_DELIVERY_TIP}
            </p>
          </>
        ) : (
          <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
            E-posta gönderimi henüz açılmadı. Doğrulama bağlantınız <strong className="break-all">{screen.email}</strong> için sırada
            bekliyor ve e-posta açılınca gönderilecek. Bağlantının süresi o zamana kadar dolarsa buradan yenisini isteyin.
          </p>
        )}
        {screen.lastMailFailed && (
          <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
            Son doğrulama e-postası gönderilemedi. Hesabınız açık; yeniden gönderebilir ya da kişisel e-postanızla devam edebilirsiniz.
          </p>
        )}
        {screen.schoolEmail && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
            Okul adresiniz ({screen.schoolEmail}) doğrulanmadı; öğrenciliğinizi organizasyon ekibi başvurunuzdaki transkripti
            inceleyerek doğrular.
          </p>
        )}
      </div>
      <UnreachableMail kind={screen.kind} needsPassword={screen.needsPassword} />
    </>
  );
}
