import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string({ error: "E-posta adresinizi girin." })
    .trim()
    .toLowerCase()
    .pipe(z.email("Geçerli bir e-posta adresi girin.")),
  password: z
    .string({ error: "Şifrenizi girin." })
    .min(1, "Şifrenizi girin.")
    .max(200, "Şifre en fazla 200 karakter olabilir."),
});

export type LoginInput = z.infer<typeof loginSchema>;
