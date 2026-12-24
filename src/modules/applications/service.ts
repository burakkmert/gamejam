// Başvuru oluşturma ve güncelleme (sunucu).

import { auditData } from "@/lib/audit";
import type { AuthUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { escapeHtml } from "@/lib/mail/mailer";
import { emailData } from "@/lib/mail/queue";
import { isFilled, storeUpload } from "@/lib/storage/files";
import { isAllowedStudentEmail } from "@/modules/accounts/email-domain";
import { claimedNumberMismatch, isUnverifiedStudent, schoolEmailMatchesEvent } from "@/modules/accounts/personal-email-rules";
import { isPhaseOpen } from "@/modules/events/queries";
import type { ApplicationInput } from "./application.schema";
import { validateDynamicAnswers } from "./dynamic-fields";
import { applicationBlocker } from "./eligibility";

export const DUPLICATE_APPLICATION = "Bu etkinliğe zaten başvurdunuz. Mevcut başvurunuzu başvuru süresi içinde güncelleyebilirsiniz.";

const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === "P2002";

/** Başvuru sayfasının ihtiyaç duyduğu her şey. */
export async function loadApplyContext(eventId: string, user: AuthUser) {
  const [event, account, phaseOpen, existing, fields, departments] = await Promise.all([
    prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { settings: true } }),
    prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { emailVerifiedAt: true, studentNumber: true, schoolEmail: true, claimedStudentNumber: true },
    }),
    isPhaseOpen(eventId, "APPLICATION"),
    prisma.application.findUnique({
      where: { eventId_userId: { eventId, userId: user.id } },
      include: { answers: true, transcriptFile: { select: { id: true, originalName: true } } },
    }),
    prisma.applicationFormField.findMany({ where: { eventId, isActive: true }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    prisma.department.findMany({
      where: { isActive: true, faculty: { isActive: true } },
      include: { faculty: { select: { name: true } } },
      orderBy: [{ faculty: { name: "asc" } }, { name: "asc" }],
    }),
  ]);

  const allowedDomain = event.settings?.allowedEmailDomain ?? "";
  // Kişisel e-postayla açılmış hesapta giriş adresi kişiseldir; alan adı beyan edilen okul adresine bakılır.
  const personalAccount = isUnverifiedStudent(account);
  const blocker = applicationBlocker({
    eventStatus: event.status,
    applicationPhaseOpen: phaseOpen,
    emailVerified: Boolean(account.emailVerifiedAt),
    emailDomainAllowed: personalAccount
      ? schoolEmailMatchesEvent(account.schoolEmail!, allowedDomain)
      : isAllowedStudentEmail(user.email, allowedDomain ? [allowedDomain] : []),
    allowedDomain,
    personalAccount,
    personalAllowed: event.settings?.allowPersonalEmail ?? false,
  });
  // Kabul/ret kararı verildikten sonra başvuru değiştirilemez.
  const editable = !blocker && (!existing || existing.status === "SUBMITTED");

  return { event, account, personalAccount, phaseOpen, existing, fields, departments, blocker, editable };
}

function receivedMail(to: string, name: string, eventName: string, panelUrl: string) {
  return {
    kind: "application.received",
    to,
    subject: `${eventName}: başvurunuz alındı`,
    text: [
      `Merhaba ${name},`,
      "",
      `${eventName} için başvurunuz alındı. Başvuru süresi bitene kadar bilgilerinizi güncelleyebilirsiniz.`,
      `Başvurunuzun durumunu panelinizden takip edebilirsiniz: ${panelUrl}`,
    ].join("\n"),
    html: `<p>Merhaba ${escapeHtml(name)},</p>
<p><strong>${escapeHtml(eventName)}</strong> için başvurunuz alındı. Başvuru süresi bitene kadar bilgilerinizi güncelleyebilirsiniz.</p>
<p><a href="${escapeHtml(panelUrl)}">Başvurumu görüntüle</a></p>`,
  };
}

export async function submitApplication(params: {
  user: AuthUser;
  eventId: string;
  input: ApplicationInput;
  formData: FormData;
  appUrl: string;
}): Promise<{ created: boolean }> {
  const { user, eventId, input, formData } = params;
  const ctx = await loadApplyContext(eventId, user);
  if (ctx.blocker) throw new ForbiddenError(ctx.blocker);
  if (!ctx.editable) throw new ConflictError("Başvurunuz değerlendirildiği için artık değiştirilemez.");

  const department = ctx.departments.find((d) => d.id === input.departmentId);
  if (!department) throw new ValidationError("Bölüm bulunamadı.", { departmentId: ["Listeden bölümünüzü seçin."] });

  // Kişisel e-postayla açılmış hesap kayıtta beyan ettiği numarayla başvurur; numara hesaba yazılmaz
  // (doğrulanmamış beyan, gerçek sahibinin numarasını kilitlememeli).
  const claimedMismatch = ctx.personalAccount ? claimedNumberMismatch(ctx.account.claimedStudentNumber, input.studentNumber) : null;
  if (claimedMismatch) {
    throw new ValidationError("Öğrenci numarası kayıtta beyan ettiğinizle aynı olmalı.", { studentNumber: [claimedMismatch] });
  }
  if (!ctx.personalAccount && ctx.account.studentNumber && ctx.account.studentNumber !== input.studentNumber) {
    throw new ValidationError("Öğrenci numarası hesabınızdakiyle aynı olmalı.", {
      studentNumber: [`Hesabınızdaki öğrenci numarası: ${ctx.account.studentNumber}`],
    });
  }

  const dynamic = validateDynamicAnswers(ctx.fields, (name) => {
    const v = formData.get(name);
    return typeof v === "string" ? v : null;
  });
  const transcript = formData.get("transcript");
  const errors: Record<string, string[]> = { ...dynamic.errors };
  if (!ctx.existing && !isFilled(transcript)) errors.transcript = ["Transkriptinizi PDF olarak yükleyin."];
  if (Object.keys(errors).length > 0) throw new ValidationError("Lütfen işaretli alanları düzeltin.", errors);

  // Dosya önce depolamaya yazılır; başvuru kaydı başarısız olsa bile kayıtsız dosya zarar vermez.
  const file = isFilled(transcript)
    ? await storeUpload({
        file: transcript,
        kind: "transcript",
        bucket: "PRIVATE",
        field: "transcript",
        uploadedById: user.id,
        eventId,
      })
    : null;

  const data = {
    category: input.category,
    fullName: input.fullName,
    studentNumber: input.studentNumber,
    phone: input.phone,
    facultyId: department.facultyId,
    departmentId: department.id,
    grade: input.grade,
    gpa: input.gpa,
    githubUrl: input.githubUrl,
    portfolioUrl: input.portfolioUrl,
    experience: input.experience,
    technologies: input.technologies,
    motivation: input.motivation,
  };

  try {
    return await prisma.$transaction(async (tx) => {
      if (!ctx.personalAccount && !ctx.account.studentNumber) {
        await tx.user.update({ where: { id: user.id }, data: { studentNumber: input.studentNumber } });
      }

      if (ctx.existing) {
        // Koşullu güncelleme: bu sırada organizatör karar verdiyse değişiklik yapılmaz.
        const updated = await tx.application.updateMany({
          where: { id: ctx.existing.id, status: "SUBMITTED" },
          data: { ...data, ...(file ? { transcriptFileId: file.id } : {}) },
        });
        if (updated.count !== 1) throw new ConflictError("Başvurunuz değerlendirildiği için artık değiştirilemez.");
        await tx.applicationAnswer.deleteMany({ where: { applicationId: ctx.existing.id } });
        await tx.applicationAnswer.createMany({
          data: dynamic.answers.map((a) => ({ ...a, applicationId: ctx.existing!.id })),
        });
        await tx.auditLog.create({
          data: auditData({
            actorId: user.id,
            eventId,
            action: "application.updated",
            entityType: "Application",
            entityId: ctx.existing.id,
          }),
        });
        return { created: false };
      }

      const application = await tx.application.create({
        data: { ...data, eventId, userId: user.id, transcriptFileId: file!.id },
      });
      await tx.applicationAnswer.createMany({
        data: dynamic.answers.map((a) => ({ ...a, applicationId: application.id })),
      });
      await tx.eventRoleAssignment.upsert({
        where: { eventId_userId_role: { eventId, userId: user.id, role: "APPLICANT" } },
        update: {},
        create: { eventId, userId: user.id, role: "APPLICANT" },
      });
      await tx.emailMessage.create({
        data: emailData({
          ...receivedMail(user.email, input.fullName, ctx.event.name, `${params.appUrl}/panel`),
          eventId,
        }),
      });
      await tx.auditLog.create({
        data: auditData({
          actorId: user.id,
          eventId,
          action: "application.submitted",
          entityType: "Application",
          entityId: application.id,
          after: { category: input.category, ...(ctx.personalAccount ? { studentVerified: false } : {}) },
        }),
      });
      return { created: true };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      const target = String((err as { meta?: { target?: unknown } }).meta?.target ?? "");
      if (target.includes("studentNumber")) {
        throw new ValidationError("Bu öğrenci numarası başka bir hesapta kayıtlı.", {
          studentNumber: ["Bu öğrenci numarası başka bir hesapta kayıtlı."],
        });
      }
      // Aynı anda iki başvuru gönderildiyse veritabanındaki benzersizlik kuralı ikincisini durdurur (kabul testi 01).
      throw new ConflictError(DUPLICATE_APPLICATION);
    }
    throw err;
  }
}

/** Başvuru sahibinin kendi başvuruları (panel). */
export function listMyApplications(userId: string) {
  return prisma.application.findMany({
    where: { userId },
    include: { event: { select: { name: true, slug: true, year: true } } },
    orderBy: { submittedAt: "desc" },
  });
}

export async function getEventIdBySlug(slug: string): Promise<string> {
  const event = await prisma.event.findUnique({ where: { slug }, select: { id: true } });
  if (!event) throw new NotFoundError("Etkinlik bulunamadı.");
  return event.id;
}
