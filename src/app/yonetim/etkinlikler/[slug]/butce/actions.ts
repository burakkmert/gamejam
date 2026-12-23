"use server";

// Bütçe, sponsorluk tutarları, envanter, ikram planı ve organizatör görevleri.
// Hepsi budget.manage izni ister; arşivlenmiş etkinlikte bu izin kapalıdır (salt okunur).

import { revalidatePath } from "next/cache";
import type { EventActor } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { ValidationError } from "@/lib/errors";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import {
  assignmentSchema,
  budgetItemSchema,
  cateringSchema,
  equipmentSchema,
  organizerTaskSchema,
  sponsorFinanceSchema,
  taskStatusSchema,
} from "@/modules/budget/rules";
import * as budget from "@/modules/budget/service";

async function run(eventId: string, work: (actor: EventActor) => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, "budget.manage");
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

/* ---------------- Bütçe ---------------- */

export async function addBudgetItemAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    await budget.addBudgetItem(actor, parseForm(budgetItemSchema, formData));
    return "Bütçe kalemi eklendi.";
  });
}

export async function removeBudgetItemAction(eventId: string, itemId: string) {
  return run(eventId, async (actor) => {
    await budget.removeBudgetItem(actor, itemId);
    return "Bütçe kalemi silindi.";
  });
}

export async function updateSponsorFinanceAction(eventId: string, sponsorId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    await budget.updateSponsorFinance(actor, sponsorId, parseForm(sponsorFinanceSchema, formData), formData.get("logo"));
    return "Sponsorluk bilgisi kaydedildi.";
  });
}

/* ---------------- Envanter ---------------- */

export async function addEquipmentAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    await budget.addEquipment(actor, parseForm(equipmentSchema, formData));
    return "Ekipman envantere eklendi.";
  });
}

export async function updateEquipmentQuantityAction(eventId: string, itemId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    const quantity = Number(formData.get("quantity"));
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new ValidationError("Adet en az 1 olan bir tam sayı olmalı.", { quantity: ["En az 1 olmalı."] });
    }
    await budget.updateEquipmentQuantity(actor, itemId, quantity);
    return "Adet güncellendi.";
  });
}

export async function removeEquipmentAction(eventId: string, itemId: string) {
  return run(eventId, async (actor) => {
    await budget.removeEquipment(actor, itemId);
    return "Ekipman envanterden çıkarıldı.";
  });
}

export async function assignEquipmentAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    await budget.assignEquipment(actor, parseForm(assignmentSchema, formData));
    return "Ekipman takıma verildi.";
  });
}

export async function returnEquipmentAction(eventId: string, assignmentId: string) {
  return run(eventId, async (actor) => {
    await budget.returnEquipment(actor, assignmentId);
    return "Ekipman iade alındı.";
  });
}

/* ---------------- İkram ---------------- */

export async function saveCateringAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    await budget.saveCateringMeal(actor, parseForm(cateringSchema, formData));
    return "İkram planı kaydedildi.";
  });
}

export async function removeCateringAction(eventId: string, mealId: string) {
  return run(eventId, async (actor) => {
    await budget.removeCateringMeal(actor, mealId);
    return "Öğün plandan çıkarıldı.";
  });
}

/* ---------------- Görevler ---------------- */

export async function addTaskAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    await budget.addOrganizerTask(actor, parseForm(organizerTaskSchema, formData));
    return "Görev eklendi.";
  });
}

export async function setTaskStatusAction(eventId: string, taskId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    const { status } = parseForm(taskStatusSchema, formData);
    await budget.setOrganizerTaskStatus(actor, taskId, status);
    return "Görev güncellendi.";
  });
}

export async function removeTaskAction(eventId: string, taskId: string) {
  return run(eventId, async (actor) => {
    await budget.removeOrganizerTask(actor, taskId);
    return "Görev silindi.";
  });
}
