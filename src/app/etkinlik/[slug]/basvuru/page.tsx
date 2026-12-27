import type { Metadata } from "next";
import { EventThemeBand } from "@/components/event-theme-band";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Checkbox, Field, FileField, Select, SubmitButton, TextArea } from "@/components/form";
import { CharacterCardForm } from "@/components/room/character-card";
import { RoomPageHead } from "@/components/room/page-head";
import { getCurrentSession } from "@/lib/auth/server";
import { formatDateTime } from "@/lib/datetime";
import { fileUrl } from "@/lib/storage/files";
import { CATEGORY_OPTIONS } from "@/modules/applications/application.schema";
import { fieldName, type DynamicField } from "@/modules/applications/dynamic-fields";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { applicationStudentNotice, STUDENT_VERIFIED_FOR_EVENT } from "@/modules/accounts/personal-email-rules";
import { getRoleView } from "@/modules/accounts/role-view";
import { loadApplyContext } from "@/modules/applications/service";
import { getEventBySlug } from "@/modules/events/queries";
import { submitApplicationAction } from "./actions";

export const metadata: Metadata = { title: "Oyuna Katıl: başvuru" };

export default function ApplyPage({ params }: PageProps<"/etkinlik/[slug]/basvuru">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event || event.status === "DRAFT") notFound();

  // Şeritteki ad role göre: öğrenci ve ziyaretçide "Oyuna Katıl", görevlide kendi panelinin adı.
  const head = (name: string, lead: string) => (
    <RoomPageHead zone="desks" name={name} title="Başvuru formu" lead={lead}>
      <EventThemeBand event={event} />
    </RoomPageHead>
  );
  const header = head("Oyuna Katıl", "Karakterini yarat: bilgilerini doldur, transkriptini yükle, oyuna katıl.");

  const session = await getCurrentSession();
  if (!session) {
    return (
      <>
        {header}
        <p className="gj-kart px-5 py-4 text-sm">
          Başvurmak için{" "}
          <Link href="/giris" className="font-bold underline">
            giriş yapın
          </Link>{" "}
          ya da öğrenci e-postanızla{" "}
          <Link href="/kayit" className="font-bold underline">
            kayıt olun
          </Link>
          .
        </p>
      </>
    );
  }

  // Başvuru öğrencilerin işidir. Görevliye form yerine paneli gösterilir; başvuru kuralı (öğrenci e-postası)
  // sunucuda ayrıca, olduğu gibi denetlenir.
  const view = await getRoleView();
  if (!view.isStudent) {
    return (
      <>
        {head(view.panelTitle ?? "Panel", "Başvurular öğrenciler içindir; senin işin panelinde.")}
        <p className="gj-kart px-5 py-4 text-sm">
          Başvuru formu öğrenciler içindir. Bu etkinlikteki işleriniz{" "}
          <Link href="/panel" className="font-bold underline">
            {view.panelTitle ?? "panelinizde"}
          </Link>{" "}
          bölümünde.
        </p>
      </>
    );
  }

  const ctx = await loadApplyContext(event.id, session.user);
  const existing = ctx.existing;
  const studentNotice = applicationStudentNotice(ctx.account, existing);
  const answerOf = (fieldId: string) => existing?.answers.find((a) => a.fieldId === fieldId)?.value;
  // Karakter kartının saydığı zorunlu alanlar (forma alan eklenmez; yalnızca mevcut name değerleri okunur).
  const requiredNames = [
    "fullName",
    "studentNumber",
    "phone",
    "departmentId",
    "grade",
    "gpa",
    "category",
    ...(existing ? [] : ["transcript"]),
    ...ctx.fields.filter((f) => f.required).map((f) => fieldName(f.id)),
  ];
  const categoryLabels = Object.fromEntries(CATEGORY_OPTIONS.map((o) => [o.value, o.label]));

  return (
    <>
      {header}

      {existing && (
        <div className="gj-kart flex flex-col gap-1 px-5 py-4 text-sm">
          <p>
            Durum: <span className="gj-cip">{APPLICATION_STATUS_LABELS[existing.status]}</span>
          </p>
          <p className="text-zinc-500">
            Gönderildi: {formatDateTime(existing.submittedAt)} · Son güncelleme: {formatDateTime(existing.updatedAt)}
          </p>
          <p>
            Transkript:{" "}
            <a href={fileUrl(existing.transcriptFile.id)} className="font-bold underline" target="_blank" rel="noopener noreferrer">
              {existing.transcriptFile.originalName}
            </a>
          </p>
        </div>
      )}

      {ctx.blocker && (
        <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {ctx.blocker}
          {existing ? " Başvurunuz bu haliyle değerlendirilecek." : ""}
        </p>
      )}

      {studentNotice === "verified" && (
        <p role="status" className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-400/50 dark:bg-emerald-950/50 dark:text-emerald-200">
          {STUDENT_VERIFIED_FOR_EVENT}
        </p>
      )}

      {studentNotice === "unverified" && !ctx.blocker && (
        <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          Kişisel e-postayla devam ediyorsunuz; öğrenciliğiniz doğrulanmadı. Organizasyon ekibi yüklediğiniz transkripti inceleyip
          öğrenciliğinizi onaylamadan başvurunuz kabul edilemez. Öğrenci numaranız kayıtta beyan ettiğinizle aynı olmalı.
        </p>
      )}

      {ctx.editable && (
        <CharacterCardForm required={requiredNames} categoryLabels={categoryLabels}>
          <ActionForm action={submitApplicationAction.bind(null, event.id)} upload={{ islem: "basvuru", args: [event.id] }} className="gj-kart flex flex-col gap-6 p-5 sm:p-6">
            <fieldset className="flex min-w-0 flex-col gap-4">
              <legend className="mb-2 text-lg font-extrabold">Kişisel bilgiler</legend>
              <Field name="fullName" label="Ad soyad" defaultValue={existing?.fullName ?? session.user.name} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  name="studentNumber"
                  label="Öğrenci numarası"
                  inputMode="numeric"
                  defaultValue={existing?.studentNumber ?? (ctx.personalAccount ? ctx.account.claimedStudentNumber : ctx.account.studentNumber) ?? ""}
                />
                <Field name="phone" label="Telefon" type="tel" autoComplete="tel" defaultValue={existing?.phone ?? ""} />
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">E-posta: {session.user.email}</p>
            </fieldset>
  
            <fieldset className="flex min-w-0 flex-col gap-4">
              <legend className="mb-2 text-lg font-extrabold">Öğrenim bilgileri</legend>
              <Select
                name="departmentId"
                label="Fakülte / bölüm"
                defaultValue={existing?.departmentId ?? ""}
                options={[
                  { value: "", label: "Seçin" },
                  ...ctx.departments.map((d) => ({ value: d.id, label: `${d.faculty.name} — ${d.name}` })),
                ]}
              />
              <div className="grid gap-4 sm:grid-cols-3">
                <Select
                  name="grade"
                  label="Sınıf"
                  defaultValue={existing ? String(existing.grade) : ""}
                  options={[{ value: "", label: "Seçin" }, ...[1, 2, 3, 4, 5, 6].map((g) => ({ value: String(g), label: `${g}. sınıf` }))]}
                />
                <Field
                  name="gpa"
                  label="Genel not ortalaması"
                  inputMode="decimal"
                  hint="4'lük sistemde, ör. 3,25"
                  defaultValue={existing ? String(existing.gpa) : ""}
                />
                <Select
                  name="category"
                  label="Kategori"
                  defaultValue={existing?.category ?? ""}
                  options={[{ value: "", label: "Seçin" }, ...CATEGORY_OPTIONS]}
                />
              </div>
              <FileField
                name="transcript"
                label={existing ? "Yeni transkript (değiştirmek istemiyorsanız boş bırakın)" : "Transkript"}
                accept="application/pdf"
                hint="PDF, en fazla 10 MB. Yalnızca siz ve etkinlik organizatörleri görebilir."
                required={!existing}
              />
            </fieldset>
  
            <fieldset className="flex min-w-0 flex-col gap-4">
              <legend className="mb-2 text-lg font-extrabold">Deneyim (isteğe bağlı)</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field name="githubUrl" label="GitHub" required={false} hint="Kullanıcı adı ya da github.com adresi" defaultValue={existing?.githubUrl ?? ""} />
                <Field name="portfolioUrl" label="Portfolyo" type="url" required={false} defaultValue={existing?.portfolioUrl ?? ""} />
              </div>
              <TextArea name="experience" label="Önceki deneyim" defaultValue={existing?.experience} />
              <TextArea name="technologies" label="Bildiğiniz teknolojiler ve araçlar" rows={3} defaultValue={existing?.technologies} />
              <TextArea name="motivation" label="Neden katılmak istiyorsunuz?" defaultValue={existing?.motivation} />
            </fieldset>
  
            {ctx.fields.length > 0 && (
              <fieldset className="flex min-w-0 flex-col gap-4">
                <legend className="mb-2 text-lg font-extrabold">Ek sorular</legend>
                {ctx.fields.map((f) => (
                  <DynamicInput key={f.id} field={f} value={answerOf(f.id)} />
                ))}
              </fieldset>
            )}
  
            <SubmitButton pendingText="Gönderiliyor…">{existing ? "Başvurumu güncelle" : "Başvuruyu gönder"}</SubmitButton>
          </ActionForm>
        </CharacterCardForm>
      )}
    </>
  );
}

function DynamicInput({ field, value }: { field: DynamicField; value?: string }) {
  const name = fieldName(field.id);
  const label = field.required ? field.label : `${field.label} (isteğe bağlı)`;
  switch (field.type) {
    case "TEXTAREA":
      return <TextArea name={name} label={label} defaultValue={value} required={field.required} />;
    case "SELECT":
      return (
        <Select
          name={name}
          label={label}
          defaultValue={value ?? ""}
          options={[{ value: "", label: "Seçin" }, ...field.options.map((o) => ({ value: o, label: o }))]}
        />
      );
    case "CHECKBOX":
      return <Checkbox name={name} label={field.label} defaultChecked={value === "Evet"} />;
    case "NUMBER":
      return <Field name={name} label={label} inputMode="decimal" defaultValue={value} required={field.required} />;
    case "URL":
      return <Field name={name} label={label} type="url" defaultValue={value} required={field.required} />;
    default:
      return <Field name={name} label={label} defaultValue={value} required={field.required} />;
  }
}
