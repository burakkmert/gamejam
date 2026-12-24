import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Checkbox, Field, FileField, SubmitButton, TextArea } from "@/components/form";
import { Pager } from "@/components/pager";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { PAGE_PARAM, pageHref, parsePage } from "@/lib/pagination";
import { fileUrl } from "@/lib/storage/files";
import { CERTIFICATE_STATUS_LABELS, CERTIFICATE_TYPE_LABELS } from "@/modules/certificates/rules";
import { listCertificates, listTemplates } from "@/modules/certificates/service";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import {
  defineCertificatesAction,
  processQueueAction,
  requiresSubmissionAction,
  revokeCertificateAction,
  saveCertificateTemplateAction,
} from "./actions";

const STATUS_STYLES = {
  PENDING: "bg-zinc-100 text-zinc-800",
  ISSUED: "bg-emerald-100 text-emerald-900",
  FAILED: "bg-amber-100 text-amber-900",
  REVOKED: "bg-red-100 text-red-800",
} as const;

export default function CertificatesAdminPage({ params, searchParams }: PageProps<"/yonetim/etkinlikler/[slug]/belgeler">) {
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
  const { event, allowed, canDo } = await loadManagedEvent(slug);
  if (!allowed) return <NoAccess />;
  const editable = canDo("certificates.manage");
  const [templates, certificatePage, settings] = await Promise.all([
    listTemplates(event.id),
    listCertificates(event.id, parsePage(query[PAGE_PARAM])),
    prisma.eventSettings.findUnique({ where: { eventId: event.id }, select: { certificateRequiresSubmission: true } }),
  ]);
  const { items: certificates, total, waiting, page, pages } = certificatePage;
  const path = `/yonetim/etkinlikler/${slug}/belgeler`;

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Belgeleri tanımla"
        description="Koşulu sağlayanlara belge tanımlanır ve PDF'ler kuyrukta üretilir: katılımcı (devam eşiği + ayara göre oyun teslimi), eğitmen ve yardımcı eğitmen (en az bir oturum), jüri (en az bir onaylı değerlendirme), ödül (sonuçlar açıklandıktan sonra). Aynı belge iki kez tanımlanmaz."
      >
        <ActionForm action={requiresSubmissionAction.bind(null, event.id)} className="flex flex-wrap items-end gap-3">
          <Checkbox
            name="requiresSubmission"
            label="Katılım belgesi için takımın oyun teslim etmiş olması şart"
            defaultChecked={settings?.certificateRequiresSubmission ?? true}
          />
          {editable && <SubmitButton variant="secondary">Kaydet</SubmitButton>}
        </ActionForm>
        {editable && (
          <div className="flex flex-wrap gap-3">
            <ActionForm action={defineCertificatesAction.bind(null, event.id)}>
              <SubmitButton pendingText="Tanımlanıyor…">Belgeleri tanımla ve üret</SubmitButton>
            </ActionForm>
            {waiting > 0 && (
              <ActionForm action={processQueueAction.bind(null, event.id)}>
                <SubmitButton variant="secondary" pendingText="Üretiliyor…">
                  Kuyruktaki {waiting} belgeyi şimdi üret
                </SubmitButton>
              </ActionForm>
            )}
          </div>
        )}
      </Section>

      <Section title={`Belgeler (${total})`}>
        {total === 0 ? (
          <p className="text-sm text-zinc-500">Henüz belge yok.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--oda-kenar)]">
            {certificates.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">{c.user.name}</span>
                  <span>
                    {CERTIFICATE_TYPE_LABELS[c.type]}
                    {c.detail ? ` — ${c.detail}` : ""}
                  </span>
                  <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[c.status]}`}>{CERTIFICATE_STATUS_LABELS[c.status]}</span>
                  <Link href={`/belge-dogrula/${c.number}`} className="font-mono text-xs underline">
                    {c.number}
                  </Link>
                  {c.fileId && (
                    <a href={fileUrl(c.fileId)} className="text-xs underline">
                      PDF
                    </a>
                  )}
                </div>
                {c.status === "REVOKED" && (
                  <p className="text-xs text-red-800">
                    İptal: {c.revokedAt ? formatDateTime(c.revokedAt) : ""} — {c.revokeReason}
                  </p>
                )}
                {c.status === "FAILED" && <p className="text-xs text-amber-900">Hata: {c.lastError}</p>}
                {editable && c.status !== "REVOKED" && (
                  <details>
                    <summary className="cursor-pointer text-xs text-zinc-500">İptal et</summary>
                    <ActionForm action={revokeCertificateAction.bind(null, event.id, c.id)} className="mt-2 flex flex-wrap items-end gap-2">
                      <Field name="reason" label="Gerekçe" />
                      <SubmitButton variant="danger" pendingText="İptal ediliyor…" confirm="Belge iptal edilir ve geçersiz sayılır. Bu işlem geri alınamaz.">
                        Belgeyi iptal et
                      </SubmitButton>
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
        <Pager page={page} pages={pages} prevHref={pageHref(path, query, page - 1)} nextHref={pageHref(path, query, page + 1)} label="Belge sayfaları" />
      </Section>

      <Section title="Şablonlar" description="Metinde {{ad}}, {{etkinlik}} ve ödül belgesinde {{odul}} kullanılabilir. Arka plan PNG ya da JPG (A4 yatay) olabilir.">
        <div className="flex flex-col gap-4">
          {templates.map((t) => (
            <details key={t.type} className="gj-kart p-3">
              <summary className="cursor-pointer text-sm font-medium">{CERTIFICATE_TYPE_LABELS[t.type]}</summary>
              <ActionForm action={saveCertificateTemplateAction.bind(null, event.id, t.type)} upload={{ islem: "belge-sablonu", args: [event.id, t.type] }} className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field name="title" label="Başlık" defaultValue={t.title} disabled={!editable} />
                <FileField name="background" label={t.backgroundFileId ? "Arka planı değiştir" : "Arka plan (isteğe bağlı)"} accept="image/png,image/jpeg" />
                <div className="sm:col-span-2">
                  <TextArea name="body" label="Metin" rows={3} defaultValue={t.body} disabled={!editable} />
                </div>
                <Field name="signer1Name" label="1. imza: ad" defaultValue={t.signer1Name} disabled={!editable} />
                <Field name="signer1Title" label="1. imza: unvan" defaultValue={t.signer1Title} disabled={!editable} />
                <Field name="signer2Name" label="2. imza: ad" defaultValue={t.signer2Name} disabled={!editable} />
                <Field name="signer2Title" label="2. imza: unvan" defaultValue={t.signer2Title} disabled={!editable} />
                {editable && (
                  <div className="sm:col-span-2">
                    <SubmitButton variant="secondary">Kaydet</SubmitButton>
                  </div>
                )}
              </ActionForm>
            </details>
          ))}
        </div>
      </Section>
    </div>
  );
}
