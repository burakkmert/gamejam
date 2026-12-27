import type { Metadata } from "next";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/datetime";
import { mailStatusView } from "@/lib/mail/status";
import { AdminHead, Loading, NoAccess, Rozet, Section } from "../etkinlikler/ui";
import { sendTestMailAction } from "./actions";

export const metadata: Metadata = { title: "E-posta durumu" };

// Yalnızca sistem yöneticisi görür. SMTP ayarı ortam değişkenlerindedir; burada yalnızca durumu ve kuyruk
// özeti gösterilir. Şifre hiçbir zaman gösterilmez ("girilmiş / girilmemiş").
export default function MailStatusPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <AdminHead
        back={{ href: "/panel", label: "Panel" }}
        title="E-posta durumu"
        lead="SMTP ayarları barındırma servisinin ortam değişkenlerinden okunur. Değiştirdikten sonra site yeniden yayınlanmalıdır."
      />
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  if (!user.isSystemAdmin) return <NoAccess />;
  const status = mailStatusView();
  const [counts, lastFailed] = await Promise.all([
    prisma.emailMessage.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.emailMessage.findFirst({
      where: { status: "FAILED" },
      orderBy: { createdAt: "desc" },
      select: { kind: true, lastError: true, createdAt: true },
    }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count._all ?? 0;

  return (
    <>
      <Section
        vurgu={status.enabled ? undefined : "turuncu"}
        title={
          <>
            Gönderim
            <Rozet ton={status.enabled ? "yesil" : "turuncu"} nokta>
              {status.enabled ? "Açık" : "Henüz açılmadı"}
            </Rozet>
          </>
        }
        description={
          status.enabled
            ? "E-postalar kuyruğa yazılır ve cevaptan hemen sonra gönderilir; gönderilemeyenler zamanlanmış işle yeniden denenir."
            : "SMTP_HOST ya da MAIL_FROM tanımlı değil. E-postalar kuyrukta bekliyor ve deneme hakkı harcanmıyor. SMTP girilip site yeniden yayınlanınca gönderilir; bağlantısının süresi dolmuş olanlar gönderilmez."
        }
      >
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm" data-testid="eposta-durumu">
          <dt className="font-bold">Sunucu</dt>
          <dd>{status.host ? `${status.host}${status.port ? `:${status.port}` : ""}` : "—"}</dd>
          <dt className="font-bold">Kullanıcı</dt>
          <dd className="break-all">{status.user ?? "—"}</dd>
          <dt className="font-bold">Şifre</dt>
          <dd>{status.passwordSet ? "girilmiş" : "girilmemiş"}</dd>
          <dt className="font-bold">Gönderen</dt>
          <dd className="break-all">{status.from ?? "—"}</dd>
        </dl>
        {status.enabled && (
          <ActionForm action={sendTestMailAction}>
            <p className="text-sm">Deneme e-postası kuyruğa girmeden sizin adresinize ({user.email}) gönderilir.</p>
            <SubmitButton pendingText="Gönderiliyor…">Test maili gönder</SubmitButton>
          </ActionForm>
        )}
      </Section>
      <Section title="Kuyruk" description="Tüm etkinliklerdeki e-postalar.">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="font-bold">Bekleyen</dt>
          <dd>{count("PENDING")}</dd>
          <dt className="font-bold">Gönderiliyor</dt>
          <dd>{count("SENDING")}</dd>
          <dt className="font-bold">Gönderildi</dt>
          <dd>{count("SENT")}</dd>
          <dt className="font-bold">Başarısız</dt>
          <dd>{count("FAILED")}</dd>
        </dl>
        {lastFailed && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Son başarısız ({lastFailed.kind}, {formatDate(lastFailed.createdAt)}): {lastFailed.lastError ?? "—"}
          </p>
        )}
      </Section>
    </>
  );
}
