import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { fileUrl } from "@/lib/storage/files";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { loadEvaluation } from "@/modules/applications/evaluation";
import { CATEGORY_LABELS, CRITERION_LABELS, DECISION_LABELS, RUBRIC_KEYS } from "@/modules/applications/labels";
import type { GithubScoreBreakdown } from "@/modules/applications/scoring/github-score";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, Section } from "../../../ui";
import { manualDecisionAction, refreshGithubAction, rejectStudentAction, saveReviewAction, verifyStudentAction } from "../actions";

export default function ApplicationDetailPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/basvurular/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

const RUBRIC_OPTIONS = [
  { value: "", label: "Seçin" },
  { value: "1", label: "1 — çok zayıf" },
  { value: "2", label: "2 — zayıf" },
  { value: "3", label: "3 — orta" },
  { value: "4", label: "4 — iyi" },
  { value: "5", label: "5 — çok iyi" },
];

async function Content({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { event, actor, canDo } = await loadManagedEvent(slug);
  if (!canDo("applications.view")) return <NoAccess />;
  const canReview = canDo("applications.review");

  const { rows, config } = await loadEvaluation(event.id);
  const row = rows.find((r) => r.application.id === id);
  if (!row) notFound();
  const a = row.application;

  const [answers, transcript, applicant] = await Promise.all([
    prisma.applicationAnswer.findMany({ where: { applicationId: a.id }, include: { field: { select: { label: true } } } }),
    prisma.fileObject.findUnique({ where: { id: a.transcriptFileId }, select: { originalName: true, sizeBytes: true } }),
    row.personalAccount
      ? prisma.user.findUniqueOrThrow({ where: { id: a.userId }, select: { email: true, schoolEmail: true, claimedStudentNumber: true } })
      : null,
  ]);
  const myReview = a.reviews.find((r) => r.reviewerId === actor.userId);
  const breakdown = (row.github?.breakdown ?? null) as unknown as GithubScoreBreakdown | null;
  const weights = config.weights[a.category];

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/yonetim/etkinlikler/${slug}/basvurular`} className="w-fit text-sm font-bold underline-offset-4 hover:underline">
        ← Başvurular
      </Link>

      <Section title={a.fullName} description={`${CATEGORY_LABELS[a.category]} · ${APPLICATION_STATUS_LABELS[a.status]}`}>
        {applicant && (
          <div
            role="note"
            aria-label="Öğrencilik doğrulaması"
            className={`rounded-xl border px-4 py-3 text-sm ${
              a.studentVerifiedAt
                ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
                : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
            }`}
          >
            <p className="font-bold">
              {a.studentVerifiedAt
                ? `Kişisel e-postayla kayıt · öğrenciliği ${formatDateTime(a.studentVerifiedAt)} tarihinde transkriptle doğrulandı`
                : "Kişisel e-postayla kayıt · öğrenciliği doğrulanmadı"}
            </p>
            <p className="mt-1">
              Okul e-postasına doğrulama ulaşmadığını bildiren bir öğrenci. Giriş adresi: {applicant.email}. Beyan edilen okul adresi:{" "}
              {applicant.schoolEmail} (doğrulanmadı), öğrenci no: {applicant.claimedStudentNumber ?? "—"} (doğrulanmadı).
            </p>
            {!a.studentVerifiedAt && (
              <p className="mt-1">
                Transkriptteki ad, numara ve bölümün başvuruyla aynı olduğunu kontrol edin. Öğrencilik doğrulanmadan başvuru kabul edilemez, asil
                ya da yedek yapılamaz.
              </p>
            )}
          </div>
        )}
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Item label="Öğrenci no" value={a.studentNumber} />
          <Item label="Telefon" value={a.personalDataPurgedAt ? "Silindi (saklama süresi doldu)" : a.phone} />
          <Item label="Fakülte / bölüm" value={`${a.faculty.name} — ${a.department.name}`} />
          <Item label="Sınıf / ortalama" value={`${a.grade}. sınıf · ${Number(a.gpa).toFixed(2)}`} />
          <Item label="Başvuru" value={formatDateTime(a.submittedAt)} />
          <Item label="Önceki yıl reddedildi" value={row.previouslyRejected ? "Evet (+bonus)" : "Hayır"} />
          {a.portfolioUrl && (
            <div>
              <dt className="text-zinc-500">Portfolyo</dt>
              <dd>
                <a href={a.portfolioUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                  {a.portfolioUrl}
                </a>
              </dd>
            </div>
          )}
          {a.decisionReason && <Item label="Karar gerekçesi" value={a.decisionReason} />}
        </dl>
        {[
          ["Deneyim", a.experience],
          ["Teknolojiler", a.technologies],
          ["Motivasyon", a.motivation],
          ...answers.map((x) => [x.field.label, x.value] as const),
        ]
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label} className="text-sm">
              <p className="font-medium">{label}</p>
              <p className="whitespace-pre-line text-zinc-700 dark:text-zinc-300">{value}</p>
            </div>
          ))}

        <div className="flex flex-wrap items-center gap-3 text-sm">
          {a.personalDataPurgedAt ? (
            <p className="text-zinc-600 dark:text-zinc-400">
              Saklama süresi dolduğu için transkript ve iletişim bilgisi {a.personalDataPurgedAt.toLocaleDateString("tr-TR")} tarihinde silindi.
            </p>
          ) : (
            <a href={fileUrl(a.transcriptFileId)} target="_blank" rel="noopener noreferrer" className="font-medium underline">
              Transkripti aç ({transcript?.originalName})
            </a>
          )}
          {canReview && !a.personalDataPurgedAt && (
            <ActionForm action={verifyStudentAction.bind(null, event.id, a.id, !a.studentVerifiedAt)} className="flex">
              <SubmitButton variant="secondary" pendingText="…">
                {a.studentVerifiedAt
                  ? "Öğrenci onayını kaldır"
                  : row.personalAccount
                    ? "Öğrenciliği doğrula"
                    : "Transkripti inceledim, öğrenciliği onayla"}
              </SubmitButton>
            </ActionForm>
          )}
          {canReview && row.studentCheckPending && a.status === "SUBMITTED" && (
            <ActionForm action={rejectStudentAction.bind(null, event.id, a.id)} className="flex">
              <SubmitButton
                variant="secondary"
                pendingText="…"
                confirm="Öğrencilik doğrulanamadıysa başvuru reddedilir ve adaya ret e-postası gider. Devam edilsin mi?"
              >
                Öğrenciliği reddet
              </SubmitButton>
            </ActionForm>
          )}
        </div>
      </Section>

      <Section title="GitHub" description="Otomatik ön puan 0–100. GitHub'a ulaşılamazsa puan 'bekliyor' kalır; diğer kriterler işlemeye devam eder.">
        {!row.username ? (
          <p className="text-sm text-zinc-500">GitHub hesabı verilmemiş.</p>
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            <p>
              <a href={`https://github.com/${row.username}`} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                github.com/{row.username}
              </a>{" "}
              ·{" "}
              {row.github?.status === "ok"
                ? `Ön puan ${row.github.score}/100 (${formatDateTime(row.github.fetchedAt)})`
                : row.github?.status === "not_found"
                  ? "Hesap bulunamadı"
                  : "Bekliyor — GitHub'dan henüz alınamadı"}
            </p>
            {breakdown && (
              <ul className="list-disc pl-5 text-zinc-700 dark:text-zinc-300">
                <li>Aktivite: {breakdown.activity.toFixed(1)}</li>
                <li>Özgün depolar: {breakdown.ownRepos.toFixed(1)}</li>
                <li>
                  Oyun depoları: {breakdown.gameRepos.toFixed(1)}
                  {breakdown.gameRepoDetails.length > 0 &&
                    ` — ${breakdown.gameRepoDetails.map((g) => `${g.name} (${g.matched.join(", ")})`).join("; ")}`}
                </li>
                <li>Belgelenmiş depolar: {breakdown.documentedRepos.toFixed(1)}</li>
              </ul>
            )}
            {canReview && (
              <ActionForm action={refreshGithubAction.bind(null, event.id, a.id)} className="flex">
                <SubmitButton variant="secondary" pendingText="GitHub'a soruluyor…">
                  GitHub özetini yenile
                </SubmitButton>
              </ActionForm>
            )}
          </div>
        )}
      </Section>

      <Section
        title="Organizatör puanları"
        description={`Ortalama ${row.score.baseScore.toFixed(1)} + bonus ${row.score.bonus} = ${row.score.total.toFixed(1)}${
          row.score.needsDiscussion ? " · Puanlar arasında fark eşiği aşıldı: tartışılacak" : ""
        }`}
      >
        <div className="overflow-x-auto" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="py-1 pr-3">Organizatör</th>
                {RUBRIC_KEYS.map((k) => (
                  <th key={k} className="py-1 pr-3">{CRITERION_LABELS[k]}</th>
                ))}
                <th className="py-1 pr-3">Puan</th>
              </tr>
            </thead>
            <tbody>
              {a.reviews.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="py-1 pr-3">
                    {r.reviewer.name}
                    {r.privateNote && <p className="text-xs text-zinc-500">Not: {r.privateNote}</p>}
                    {r.githubOverride !== null && (
                      <p className="text-xs text-zinc-500">
                        GitHub {r.githubOverride} — {r.githubOverrideReason}
                      </p>
                    )}
                  </td>
                  {RUBRIC_KEYS.map((k) => (
                    <td key={k} className="py-1 pr-3">{r[k]}</td>
                  ))}
                  <td className="py-1 pr-3 font-medium">
                    {row.score.perReviewer.find((p) => p.reviewerId === r.reviewerId)?.score.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-zinc-500">
          Ağırlıklar ({CATEGORY_LABELS[a.category]}):{" "}
          {Object.entries(weights)
            .map(([k, w]) => `${CRITERION_LABELS[k as keyof typeof CRITERION_LABELS]} ${w}`)
            .join(" · ")}
        </p>
      </Section>

      {canReview && (
        <Section title="Sizin puanınız" description="Her organizatör yalnızca kendi puanını görür ve değiştirir; notlar yalnızca organizatörlere görünür.">
          <ActionForm action={saveReviewAction.bind(null, event.id, a.id)}>
            <div className="grid gap-4 sm:grid-cols-4">
              {RUBRIC_KEYS.map((k) => (
                <Select key={k} name={k} label={CRITERION_LABELS[k]} options={RUBRIC_OPTIONS} defaultValue={myReview ? String(myReview[k]) : ""} />
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field
                name="githubOverride"
                label="GitHub puanını değiştir (0–100)"
                required={false}
                inputMode="numeric"
                defaultValue={myReview?.githubOverride ?? ""}
                hint="Boş bırakırsanız otomatik ön puan kullanılır."
              />
              <div className="sm:col-span-2">
                <Field name="githubOverrideReason" label="Gerekçe" required={false} defaultValue={myReview?.githubOverrideReason ?? ""} />
              </div>
            </div>
            <TextArea name="privateNote" label="Özel not" rows={3} defaultValue={myReview?.privateNote} />
            <SubmitButton>{myReview ? "Puanımı güncelle" : "Puanımı kaydet"}</SubmitButton>
          </ActionForm>
        </Section>
      )}

      {canReview && (
        <Section
          title="Elle karar"
          description="Sıralamadan farklı bir karar verirseniz gerekçe zorunludur ve işlem kaydına yazılır. Kabulde kontenjan kontrol edilir."
        >
          <ActionForm action={manualDecisionAction.bind(null, event.id, a.id)}>
            <Select
              name="decision"
              label="Karar"
              options={Object.entries(DECISION_LABELS).map(([value, label]) => ({ value, label }))}
            />
            <TextArea name="reason" label="Gerekçe" rows={2} />
            <SubmitButton variant="secondary" pendingText="Uygulanıyor…">
              Kararı uygula
            </SubmitButton>
          </ActionForm>
        </Section>
      )}
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-zinc-500">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
