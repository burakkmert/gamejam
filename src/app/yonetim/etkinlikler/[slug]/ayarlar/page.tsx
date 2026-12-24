import { Suspense } from "react";
import { ActionForm, Checkbox, Field, SubmitButton } from "@/components/form";
import { prisma } from "@/lib/db";
import { loadManagedEvent } from "@/modules/events/guard";
import { DEFAULT_EMAIL_DOMAIN } from "@/modules/events/service";
import { DEFAULT_CHECK_IN } from "@/modules/trainings/rules";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { updateSettingsAction } from "../actions";

export default function EventSettingsPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/ayarlar">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, allowed, canDo } = await loadManagedEvent(slug);
  if (!allowed) return <NoAccess />;
  const canEdit = canDo("event.edit");
  const disabled = !canEdit;

  const s = await prisma.eventSettings.findUnique({ where: { eventId: event.id } });
  const v = {
    allowedEmailDomain: s?.allowedEmailDomain ?? DEFAULT_EMAIL_DOMAIN,
    allowPersonalEmail: s?.allowPersonalEmail ?? false,
    programmerQuota: s?.programmerQuota ?? 16,
    designerQuota: s?.designerQuota ?? 8,
    reserveCount: s?.reserveCount ?? 5,
    priorityGrades: (s?.priorityGrades ?? [2, 3]).join(","),
    gradeBonus: s?.gradeBonus ?? 10,
    previouslyRejectedBonus: s?.previouslyRejectedBonus ?? 10,
    disagreementThreshold: s?.disagreementThreshold ?? 20,
    inviteResponseDays: s?.inviteResponseDays ?? 3,
    attendancePercent: s ? Math.round(Number(s.attendanceThreshold) * 100) : 70,
    lateAfterMinutes: s?.lateAfterMinutes ?? DEFAULT_CHECK_IN.lateAfterMinutes,
    checkInBeforeMinutes: s?.checkInBeforeMinutes ?? DEFAULT_CHECK_IN.checkInBeforeMinutes,
    checkInAfterMinutes: s?.checkInAfterMinutes ?? DEFAULT_CHECK_IN.checkInAfterMinutes,
    teamCount: s?.teamCount ?? 8,
    programmersPerTeam: s?.programmersPerTeam ?? 2,
    designersPerTeam: s?.designersPerTeam ?? 1,
  };

  return (
    <ActionForm action={updateSettingsAction.bind(null, event.id)} className="flex flex-col gap-6">
      {!canEdit && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section title="Başvuru" description="Başvuruda kabul edilen e-posta adresi ve öncelik kuralları.">
        <Field
          name="allowedEmailDomain"
          label="Öğrenci e-posta alan adı"
          defaultValue={v.allowedEmailDomain}
          hint="Yalnızca bu alan adıyla biten adreslerden başvuru kabul edilir."
          disabled={disabled}
        />
        <Checkbox
          name="allowPersonalEmail"
          label="Kişisel e-postayla başvuruya izin ver"
          defaultChecked={v.allowPersonalEmail}
          hint="Okul e-postasına doğrulama ulaşmayan öğrenci kişisel e-postayla kayıt olup transkriptle başvurabilir. Okul adresi doğrulanmaz; öğrenciliği siz transkripti inceleyip onaylamadan başvuru kabul edilemez, asil ya da yedek yapılamaz."
          disabled={disabled}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="priorityGrades" label="Öncelikli sınıflar" defaultValue={v.priorityGrades} hint="Virgülle ayırın, ör. 2,3" disabled={disabled} />
          <Field name="gradeBonus" label="Öncelikli sınıf ek puanı" type="number" min={0} defaultValue={v.gradeBonus} disabled={disabled} />
          <Field
            name="previouslyRejectedBonus"
            label="Önceki yıl reddedilene ek puan"
            type="number"
            min={0}
            defaultValue={v.previouslyRejectedBonus}
            disabled={disabled}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="disagreementThreshold"
            label="Organizatör puan farkı eşiği"
            type="number"
            min={0}
            defaultValue={v.disagreementThreshold}
            hint="İki organizatörün puanı bu kadar farklıysa başvuru yeniden incelemeye düşer."
            disabled={disabled}
          />
          <Field
            name="inviteResponseDays"
            label="Kabul davetine cevap süresi (gün)"
            type="number"
            min={0}
            defaultValue={v.inviteResponseDays}
            disabled={disabled}
          />
        </div>
      </Section>

      <Section title="Kontenjan">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="programmerQuota" label="Programcı kontenjanı" type="number" min={0} defaultValue={v.programmerQuota} disabled={disabled} />
          <Field name="designerQuota" label="Tasarımcı kontenjanı" type="number" min={0} defaultValue={v.designerQuota} disabled={disabled} />
          <Field name="reserveCount" label="Yedek aday sayısı" type="number" min={0} defaultValue={v.reserveCount} disabled={disabled} />
        </div>
      </Section>

      <Section title="Eğitim ve takımlar">
        <Field
          name="attendancePercent"
          label="Devam eşiği (%)"
          type="number"
          min={0}
          max={100}
          defaultValue={v.attendancePercent}
          hint="Yarışmaya katılmak için eğitimlerin en az bu kadarına katılmak gerekir."
          disabled={disabled}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            name="lateAfterMinutes"
            label="Geç sayılma süresi (dakika)"
            type="number"
            min={0}
            max={240}
            defaultValue={v.lateAfterMinutes}
            hint="Oturum başladıktan bu kadar dakika sonra QR okutan geç sayılır."
            disabled={disabled}
          />
          <Field
            name="checkInBeforeMinutes"
            label="Yoklama kaç dakika önce açılsın?"
            type="number"
            min={0}
            max={240}
            defaultValue={v.checkInBeforeMinutes}
            hint="QR yoklama oturum başlamadan bu kadar önce açılır."
            disabled={disabled}
          />
          <Field
            name="checkInAfterMinutes"
            label="Yoklama kaç dakika sonra kapansın?"
            type="number"
            min={0}
            max={240}
            defaultValue={v.checkInAfterMinutes}
            hint="QR yoklama oturum bittikten bu kadar sonra kapanır."
            disabled={disabled}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="teamCount" label="Takım sayısı" type="number" min={0} defaultValue={v.teamCount} disabled={disabled} />
          <Field name="programmersPerTeam" label="Takım başına programcı" type="number" min={0} defaultValue={v.programmersPerTeam} disabled={disabled} />
          <Field name="designersPerTeam" label="Takım başına tasarımcı" type="number" min={0} defaultValue={v.designersPerTeam} disabled={disabled} />
        </div>
      </Section>

      {canEdit && <SubmitButton>Ayarları kaydet</SubmitButton>}
    </ActionForm>
  );
}
