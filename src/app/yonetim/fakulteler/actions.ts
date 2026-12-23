"use server";

import { revalidatePath } from "next/cache";
import { requireSystemPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import {
  addDepartment,
  addFaculty,
  departmentSchema,
  facultySchema,
  setDepartmentActive,
} from "@/modules/accounts/catalog";

async function run(work: () => Promise<void>, message: string): Promise<FormState> {
  try {
    await work();
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

export async function addFacultyAction(_p: FormState, formData: FormData) {
  return run(async () => {
    const actor = await requireSystemPermission("system.catalog.manage");
    await addFaculty(actor, parseForm(facultySchema, formData).name);
  }, "Fakülte eklendi.");
}

export async function addDepartmentAction(_p: FormState, formData: FormData) {
  return run(async () => {
    const actor = await requireSystemPermission("system.catalog.manage");
    const input = parseForm(departmentSchema, formData);
    await addDepartment(actor, input.facultyId, input.name);
  }, "Bölüm eklendi.");
}

export async function setDepartmentActiveAction(departmentId: string, isActive: boolean) {
  return run(async () => {
    const actor = await requireSystemPermission("system.catalog.manage");
    await setDepartmentActive(actor, departmentId, isActive);
  }, isActive ? "Bölüm yeniden listeye eklendi." : "Bölüm listeden kaldırıldı.");
}
