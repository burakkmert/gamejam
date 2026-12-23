// Form işlemlerinin (server action) forma döndürdüğü ortak sonuç biçimi ve yardımcılar.

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { AppError, ValidationError } from "@/lib/errors";

export interface FormState {
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  /** İşlem başarıyla bittiyse true. */
  done?: boolean;
}

export type FormAction = (previous: FormState, formData: FormData) => Promise<FormState>;

/**
 * Servisten gelen hatayı forma gösterilecek biçime çevirir. Beklenmeyen hatanın ayrıntısı gösterilmez.
 * Next.js'in kendi yönlendirme ve "bulunamadı" sinyalleri yutulmaz, olduğu gibi fırlatılır.
 */
export function errorToFormState(err: unknown): FormState {
  unstable_rethrow(err);
  if (err instanceof ValidationError) {
    return { message: err.message, fieldErrors: err.fieldErrors };
  }
  if (err instanceof AppError) return { message: err.message };
  console.error(err);
  return { message: "Beklenmeyen bir hata oluştu." };
}

/** Form verisini şemayla doğrular; geçersizse alan alan hatalarla ValidationError fırlatır. */
export function parseForm<T extends z.ZodType>(schema: T, formData: FormData): z.infer<T> {
  const raw: Record<string, FormDataEntryValue> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("$ACTION")) raw[key] = value;
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const flat = z.flattenError(result.error);
    throw new ValidationError(
      flat.formErrors[0] ?? "Lütfen işaretli alanları düzeltin.",
      flat.fieldErrors as Record<string, string[]>,
    );
  }
  return result.data;
}
