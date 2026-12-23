import { z } from "zod";

/**
 * Yeni şifre kuralı: en az 10 karakter, en az bir harf ve bir rakam.
 * Uzunluk, karmaşık kurallardan daha fazla güvenlik sağlar; üst sınır ise
 * çok uzun girdilerle sunucunun yorulmasını önler.
 */
export const newPasswordField = z
  .string({ error: "Yeni şifrenizi girin." })
  .min(10, "Şifre en az 10 karakter olmalı.")
  .max(200, "Şifre en fazla 200 karakter olabilir.")
  .regex(/\p{L}/u, "Şifre en az bir harf içermeli.")
  .regex(/\d/, "Şifre en az bir rakam içermeli.");

export const PASSWORD_HINT = "En az 10 karakter; en az bir harf ve bir rakam.";

const passwordsMatch = {
  check: (d: { newPassword: string; confirmPassword: string }) => d.newPassword === d.confirmPassword,
  params: { message: "Şifreler eşleşmiyor.", path: ["confirmPassword"] },
};

export const changePasswordSchema = z
  .object({
    currentPassword: z.string({ error: "Mevcut şifrenizi girin." }).min(1, "Mevcut şifrenizi girin."),
    newPassword: newPasswordField,
    confirmPassword: z.string({ error: "Yeni şifreyi tekrar girin." }),
  })
  .refine(passwordsMatch.check, passwordsMatch.params);

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "Bağlantı geçersiz."),
    newPassword: newPasswordField,
    confirmPassword: z.string({ error: "Yeni şifreyi tekrar girin." }),
  })
  .refine(passwordsMatch.check, passwordsMatch.params);

export const forgotPasswordSchema = z.object({
  email: z
    .string({ error: "E-posta adresinizi girin." })
    .trim()
    .toLowerCase()
    .pipe(z.email("Geçerli bir e-posta adresi girin.")),
});
