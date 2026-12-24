"use server";

import { errorToFormState, type FormState } from "@/lib/form-state";
import { prisma } from "@/lib/db";
import { verifyEmail } from "@/modules/accounts/register";
import { roleViewFor } from "@/modules/accounts/role-view";

export async function verifyEmailAction(token: string): Promise<FormState> {
  let message: string;
  try {
    const { userId } = await verifyEmail(token);
    const { isSystemAdmin, schoolEmail } = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { isSystemAdmin: true, schoolEmail: true },
    });
    const view = await roleViewFor(userId, isSystemAdmin);
    // Sonraki adım role göre: öğrenci başvurur, ekip kaydındaki kişinin isteği artık onaylanabilir.
    // Kişisel e-postayla açılmış hesapta doğrulanan kişisel adrestir; okul adresi ve öğrencilik doğrulanmadı.
    message = schoolEmail
      ? "E-posta adresiniz doğrulandı. Kişisel e-postaya izin veren etkinliklere transkriptle başvurabilirsiniz; okul adresiniz ve öğrenciliğiniz organizasyon ekibi transkripti inceleyince doğrulanır."
      : view.isStudent
        ? "E-posta adresiniz doğrulandı. Artık etkinliklere başvurabilirsiniz."
        : view.sections.includes("pending")
          ? "E-posta adresiniz doğrulandı. Rol isteğiniz artık organizasyon ekibi tarafından onaylanabilir."
          : "E-posta adresiniz doğrulandı.";
  } catch (err) {
    return errorToFormState(err);
  }
  return { done: true, message };
}
