// Fakülte ve bölüm listeleri (yönetim panelinden yönetilir).

import { z } from "zod";
import { audit } from "@/lib/audit";
import type { SystemActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";

export const facultySchema = z.object({
  name: z.string().trim().min(3, "Fakülte adını girin.").max(150, "En fazla 150 karakter olabilir."),
});

export const departmentSchema = z.object({
  facultyId: z.string().min(1, "Fakülte seçin."),
  name: z.string().trim().min(2, "Bölüm adını girin.").max(150, "En fazla 150 karakter olabilir."),
});

const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === "P2002";

export async function addFaculty(actor: SystemActor, name: string) {
  try {
    const faculty = await prisma.faculty.create({ data: { name } });
    await audit({ actorId: actor.userId, action: "catalog.faculty_added", entityType: "Faculty", entityId: faculty.id, after: { name } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu adla bir fakülte zaten var.");
    throw err;
  }
}

export async function addDepartment(actor: SystemActor, facultyId: string, name: string) {
  if (!(await prisma.faculty.findUnique({ where: { id: facultyId }, select: { id: true } }))) {
    throw new NotFoundError("Fakülte bulunamadı.");
  }
  try {
    const department = await prisma.department.create({ data: { facultyId, name } });
    await audit({
      actorId: actor.userId,
      action: "catalog.department_added",
      entityType: "Department",
      entityId: department.id,
      after: { facultyId, name },
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu fakültede aynı adla bir bölüm zaten var.");
    throw err;
  }
}

/** Kaldırmak yerine pasifleştirilir; eski başvurulardaki bölüm bilgisi bozulmaz. */
export async function setDepartmentActive(actor: SystemActor, departmentId: string, isActive: boolean) {
  const result = await prisma.department.updateMany({ where: { id: departmentId }, data: { isActive } });
  if (result.count === 0) throw new NotFoundError("Bölüm bulunamadı.");
  await audit({
    actorId: actor.userId,
    action: "catalog.department_updated",
    entityType: "Department",
    entityId: departmentId,
    after: { isActive },
  });
}
