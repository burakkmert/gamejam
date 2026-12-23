// Organizatörün başvuru formuna eklediği dinamik alanların doğrulanması (saf fonksiyon).

import type { FormFieldType } from "@/generated/prisma/client";

export interface DynamicField {
  id: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  options: string[];
}

export const FIELD_TYPE_LABELS: Record<FormFieldType, string> = {
  TEXT: "Kısa metin",
  TEXTAREA: "Uzun metin",
  NUMBER: "Sayı",
  URL: "Bağlantı",
  SELECT: "Seçenek listesi",
  CHECKBOX: "Onay kutusu",
};

/** Formdaki alan adı: dinamik alanlar "field_<id>" adıyla gönderilir. */
export const fieldName = (id: string) => `field_${id}`;

/**
 * Cevapları kontrol eder. Boş bırakılan isteğe bağlı alanlar kaydedilmez.
 * Dönen hatalar formdaki alan adlarıyla eşleşir.
 */
export function validateDynamicAnswers(
  fields: readonly DynamicField[],
  read: (name: string) => string | null,
): { answers: { fieldId: string; value: string }[]; errors: Record<string, string[]> } {
  const answers: { fieldId: string; value: string }[] = [];
  const errors: Record<string, string[]> = {};

  for (const field of fields) {
    const name = fieldName(field.id);
    const raw = (read(name) ?? "").trim();
    const error = (message: string) => {
      errors[name] = [message];
    };

    if (field.type === "CHECKBOX") {
      const checked = raw === "on" || raw === "true";
      if (field.required && !checked) error("Bu kutunun işaretlenmesi gerekiyor.");
      else answers.push({ fieldId: field.id, value: checked ? "Evet" : "Hayır" });
      continue;
    }

    if (raw === "") {
      if (field.required) error("Bu alan zorunlu.");
      continue;
    }

    switch (field.type) {
      case "TEXT":
        if (raw.length > 500) error("En fazla 500 karakter olabilir.");
        break;
      case "TEXTAREA":
        if (raw.length > 3000) error("En fazla 3000 karakter olabilir.");
        break;
      case "NUMBER":
        if (!Number.isFinite(Number(raw.replace(",", ".")))) error("Sayı girin.");
        break;
      case "URL":
        if (!/^https?:\/\/[^\s]+\.[^\s]+/.test(raw)) error("Adres http:// ya da https:// ile başlamalı.");
        break;
      case "SELECT":
        if (!field.options.includes(raw)) error("Listeden bir seçenek seçin.");
        break;
    }
    if (!errors[name]) answers.push({ fieldId: field.id, value: raw });
  }

  return { answers, errors };
}
