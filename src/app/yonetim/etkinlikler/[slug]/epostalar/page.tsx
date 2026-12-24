import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Pager } from "@/components/pager";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { DEMO_ADDRESS_NOT_SENT } from "@/lib/mail/demo-address";
import { canResendEmail } from "@/lib/mail/queue";
import { PAGE_PARAM, pageHref, pageWindow, parsePage } from "@/lib/pagination";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, Section } from "../../ui";
import { resendEmailAction } from "../basvurular/actions";

const STATUS = {
  PENDING: { label: "Sırada", cls: "bg-zinc-100 text-zinc-800" },
  SENDING: { label: "Gönderiliyor", cls: "bg-sky-100 text-sky-900" },
  SENT: { label: "Gönderildi", cls: "bg-emerald-100 text-emerald-900" },
  FAILED: { label: "Başarısız", cls: "bg-red-100 text-red-800" },
} as const;

const PAGE_SIZE = 50;

export default function EmailsPage({ params, searchParams }: PageProps<"/yonetim/etkinlikler/[slug]/epostalar">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { event, canDo } = await loadManagedEvent(slug);
  if (!canDo("applications.view")) return <NoAccess />;
  const canResend = canDo("applications.review");

  const [total, failed] = await Promise.all([
    prisma.emailMessage.count({ where: { eventId: event.id } }),
    prisma.emailMessage.count({ where: { eventId: event.id, status: "FAILED" } }),
  ]);
  const win = pageWindow(total, parsePage(query[PAGE_PARAM]), PAGE_SIZE);
  const emails = await prisma.emailMessage.findMany({
    where: { eventId: event.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: win.skip,
    take: win.take,
  });
  const path = `/yonetim/etkinlikler/${slug}/epostalar`;

  return (
    <Section
      title="E-posta gönderim durumu"
      description={`Başarısız ve gönderimi yarım kalan e-postalar otomatik olarak yeniden denenir (en fazla 5 kez). ${failed} başarısız e-posta var.`}
    >
      <div className="overflow-x-auto" tabIndex={0}>
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="py-1 pr-3">Alıcı / konu</th>
              <th className="py-1 pr-3">Durum</th>
              <th className="py-1 pr-3">Deneme</th>
              <th className="py-1 pr-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--oda-kenar)]">
            {emails.map((e) => (
              <tr key={e.id} className="align-top">
                <td className="py-2 pr-3">
                  <p>{e.to}</p>
                  <p className="text-xs text-zinc-500">
                    {e.subject} · {formatDateTime(e.createdAt)}
                  </p>
                  {e.lastError === DEMO_ADDRESS_NOT_SENT ? (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">Neden: {e.lastError}</p>
                  ) : (
                    e.lastError && <p className="text-xs text-red-700">Hata: {e.lastError}</p>
                  )}
                </td>
                <td className="py-2 pr-3">
                  <span className={`rounded px-2 py-0.5 text-xs ${STATUS[e.status].cls}`}>{STATUS[e.status].label}</span>
                </td>
                <td className="py-2 pr-3">{e.attempts}</td>
                <td className="py-2 pr-3">
                  {canResend && canResendEmail(e) && (
                    <ActionForm action={resendEmailAction.bind(null, event.id, e.id)} className="flex">
                      <SubmitButton variant="secondary" pendingText="…">
                        Yeniden gönder
                      </SubmitButton>
                    </ActionForm>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={win.current} pages={win.pages} prevHref={pageHref(path, query, win.current - 1)} nextHref={pageHref(path, query, win.current + 1)} />
      {emails.length === 0 && <p className="text-sm text-zinc-500">Bu etkinlik için henüz e-posta yok.</p>}
    </Section>
  );
}
