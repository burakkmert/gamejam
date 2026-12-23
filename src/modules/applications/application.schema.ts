// Başvuru formunun doğrulama kuralları. Formu işleyen sunucu işlemi ve başvuru
// API'si aynı şemayı kullanır; kurallar tek yerde tanımlıdır.

import { z } from "zod";
import { parseGithubUsername } from "./scoring/github-client";

const optionalLongText = (label: string) =>
  z.string().trim().max(2000, `${label} en fazla 2000 karakter olabilir.`).default("");

export const CATEGORY_OPTIONS = [
  { value: "PROGRAMMER", label: "Programcı" },
  { value: "DESIGNER", label: "Tasarımcı" },
] as const;

export const applicationSchema = z.object({
  fullName: z.string().trim().min(3, "Adınızı ve soyadınızı girin.").max(100, "En fazla 100 karakter olabilir."),
  studentNumber: z
    .string()
    .trim()
    .regex(/^\d{5,12}$/, "Öğrenci numarası 5–12 haneli bir sayı olmalı."),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s()-]/g, ""))
    .pipe(z.string().regex(/^\+?\d{10,13}$/, "Geçerli bir telefon numarası girin (ör. 05xx xxx xx xx).")),
  departmentId: z.string().trim().min(1, "Bölümünüzü seçin."),
  grade: z.coerce.number().int("Sınıf seçin.").min(1, "Sınıf seçin.").max(6, "Sınıf seçin."),
  gpa: z
    .string()
    .trim()
    .min(1, "Not ortalamasını girin (ör. 3,25).")
    .transform((v) => Number(v.replace(",", ".")))
    .pipe(
      z
        .number({ error: "Not ortalamasını sayı olarak girin (ör. 3,25)." })
        .min(0, "Not ortalaması 0 ile 4 arasında olmalı.")
        .max(4, "Not ortalaması 0 ile 4 arasında olmalı."),
    )
    .transform((v) => Math.round(v * 100) / 100),
  category: z.enum(["PROGRAMMER", "DESIGNER"], { error: "Kategori seçin." }),
  githubUrl: z
    .string()
    .trim()
    .default("")
    .transform((v, ctx) => {
      if (v === "") return null;
      const username = parseGithubUsername(v);
      if (!username) {
        ctx.addIssue({ code: "custom", message: "GitHub kullanıcı adınızı ya da github.com adresinizi girin." });
        return z.NEVER;
      }
      return `https://github.com/${username}`;
    }),
  portfolioUrl: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || /^https?:\/\/[^\s]+\.[^\s]+/.test(v), "Adres http:// ya da https:// ile başlamalı.")
    .transform((v) => (v === "" ? null : v)),
  experience: optionalLongText("Deneyim"),
  technologies: optionalLongText("Teknolojiler"),
  motivation: optionalLongText("Motivasyon"),
});

export type ApplicationInput = z.infer<typeof applicationSchema>;
