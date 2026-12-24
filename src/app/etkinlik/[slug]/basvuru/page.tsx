import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Checkbox, Field, FileField, Select, SubmitButton, TextArea } from "@/components/form";
import { getCurrentSession } from "@/lib/auth/server";
import { formatDateTime } from "@/lib/datetime";
import { fileUrl } from "@/lib/storage/files";
import { CATEGORY_OPTIONS } from "@/modules/applications/application.schema";
import { fieldName, type DynamicField } from "@/modules/applications/dynamic-fields";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { getRoleView } from "@/modules/accounts/role-view";
import { loadApplyContext } from "@/modules/applications/service";
import { getEventBySlug } from "@/modules/events/queries";
import { submitApplicationAction } from "./actions";

export const metadata: Metadata = { title: "Başvuru" };

export default function ApplyPage({ params }: PageProps<"/etkinlik/[slug]/basvuru">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-10">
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

  const header = (
    <div className="flex flex-col gap-1">
      <Link href={`/etkinlik/${slug}`} className="text-sm text-zinc-500 hover:underline">
        ← {event.name}
      </Link>
      <h1 className="text-2xl font-semibold">Başvuru formu</h1>
    </div>
  );

  const session = await getCurrentSession();
  if (!session) {
    return (
      <>
        {header}
        <p className="text-sm">
          Başvurmak için{" "}
          <Link href="/giris" className="font-medium underline">
            giriş yapın
          </Link>{" "}
          ya da öğrenci e-postanızla{" "}
          <Link href="/kayit" className="font-medium underline">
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
        {header}
        <p className="text-sm">
          Başvuru formu öğrenciler içindir. Bu etkinlikteki işleriniz{" "}
          <Link href="/panel" className="font-medium underline">
            {view.panelTitle ?? "panelinizde"}
          </Link>{" "}
          bölümünde.
        </p>
      </>
    );
  }

  const ctx = await loadApplyContext(event.id, session.user);
  const existing = ctx.existing;
  const answerOf = (fieldId: string) => existing?.answers.find((a) => a.fieldId === fieldId)?.value;

  return (
    <>
      {header}

      {existing && (
        <div className="rounded-md border border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
          <p>
            Durum: <strong>{APPLICATION_STATUS_LABELS[existing.status]}</strong>
          </p>
          <p className="text-zinc-500">
            Gönderildi: {formatDateTime(existing.submittedAt)} · Son güncelleme: {formatDateTime(existing.updatedAt)}
          </p>
          <p>
            Transkript:{" "}
            <a href={fileUrl(existing.transcriptFile.id)} className="underline" target="_blank" rel="noopener noreferrer">
              {existing.transcriptFile.originalName}
            </a>
          </p>
        </div>
      )}

      {ctx.blocker && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {ctx.blocker}
          {existing ? " Başvurunuz bu haliyle değerlendirilecek." : ""}
        </p>
      )}

      {ctx.editable && (
        <ActionForm action={submitApplicationAction.bind(null, event.id)}>
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-2 font-medium">Kişisel bilgiler</legend>
            <Field name="fullName" label="Ad soyad" defaultValue={existing?.fullName ?? session.user.name} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                name="studentNumber"
                label="Öğrenci numarası"
                inputMode="numeric"
                defaultValue={existing?.studentNumber ?? ctx.account.studentNumber ?? ""}
              />
              <Field name="phone" label="Telefon" type="tel" autoComplete="tel" defaultValue={existing?.phone ?? ""} />
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">E-posta: {session.user.email}</p>
          </fieldset>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-2 font-medium">Öğrenim bilgileri</legend>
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

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-2 font-medium">Deneyim (isteğe bağlı)</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="githubUrl" label="GitHub" required={false} hint="Kullanıcı adı ya da github.com adresi" defaultValue={existing?.githubUrl ?? ""} />
              <Field name="portfolioUrl" label="Portfolyo" type="url" required={false} defaultValue={existing?.portfolioUrl ?? ""} />
            </div>
            <TextArea name="experience" label="Önceki deneyim" defaultValue={existing?.experience} />
            <TextArea name="technologies" label="Bildiğiniz teknolojiler ve araçlar" rows={3} defaultValue={existing?.technologies} />
            <TextArea name="motivation" label="Neden katılmak istiyorsunuz?" defaultValue={existing?.motivation} />
          </fieldset>

          {ctx.fields.length > 0 && (
            <fieldset className="flex flex-col gap-4">
              <legend className="mb-2 font-medium">Ek sorular</legend>
              {ctx.fields.map((f) => (
                <DynamicInput key={f.id} field={f} value={answerOf(f.id)} />
              ))}
            </fieldset>
          )}

          <SubmitButton pendingText="Gönderiliyor…">{existing ? "Başvurumu güncelle" : "Başvuruyu gönder"}</SubmitButton>
        </ActionForm>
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
