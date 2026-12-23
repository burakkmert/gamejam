// CSV üretimi. Excel'in Türkçe karakterleri doğru açması için başa BOM eklenir ve
// ayraç olarak noktalı virgül kullanılır (Türkçe Excel varsayılanı).
// Formül enjeksiyonuna karşı = + - @ ile başlayan hücrelerin başına ' konur.

export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(";"));
  return `﻿${lines.join("\r\n")}\r\n`;
}
