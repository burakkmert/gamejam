// Tablolu rapor PDF'i (pdf-lib): maliyet raporu ve istatistik paneli kullanır.
// A4 dikey; Türkçe karakterler için DejaVu Sans gömülür (assets/fonts). Tablolar sayfaya
// sığmazsa yeni sayfaya geçer ve başlık satırı tekrarlanır. Her sayfanın altında sayfa numarası olur.

import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export interface ReportTable {
  heading: string;
  /** Tablonun altında küçük açıklama (isteğe bağlı). */
  note?: string;
  columns: readonly { label: string; align?: "left" | "right"; /** Genişlik oranı, varsayılan 1. */ weight?: number }[];
  rows: readonly (readonly (string | number)[])[];
  /** Kalın yazılan son satır (ör. toplam). */
  footer?: readonly (string | number)[];
}

export interface ReportPdfInput {
  title: string;
  subtitle: string;
  /** Başlığın altında "etiket: değer" olarak dizilen özet bilgiler. */
  summary?: readonly { label: string; value: string }[];
  tables: readonly ReportTable[];
  generatedAt: Date;
}

const PAGE: [number, number] = [595, 842];
const MARGIN = 48;
const INK = rgb(0.11, 0.11, 0.22);
const MUTED = rgb(0.42, 0.4, 0.56);
const LINE = rgb(0.87, 0.86, 0.94);
const ACCENT = rgb(0.49, 0.42, 0.94);

let fonts: Promise<[Uint8Array, Uint8Array]> | null = null;
function loadFonts() {
  const dir = path.join(process.cwd(), "assets", "fonts");
  fonts ??= Promise.all([readFile(path.join(dir, "DejaVuSans.ttf")), readFile(path.join(dir, "DejaVuSans-Bold.ttf"))]);
  return fonts;
}

/** Hücre metnini sütun genişliğine sığdırır (taşarsa "…" ile kısaltır). */
function fit(text: string, font: PDFFont, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > width) t = t.slice(0, -1);
  return `${t}…`;
}

export async function renderReportPdf(input: ReportPdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${input.title} — ${input.subtitle}`);
  pdf.setProducer("Game Jam Platformu");
  const [regularBytes, boldBytes] = await loadFonts();
  const regular = await pdf.embedFont(regularBytes, { subset: true });
  const bold = await pdf.embedFont(boldBytes, { subset: true });

  const contentWidth = PAGE[0] - MARGIN * 2;
  let page: PDFPage = pdf.addPage(PAGE);
  let y = PAGE[1] - MARGIN;

  const newPage = () => {
    page = pdf.addPage(PAGE);
    y = PAGE[1] - MARGIN;
  };
  const ensure = (height: number) => {
    if (y - height < MARGIN + 20) newPage();
  };

  // Başlık.
  page.drawRectangle({ x: MARGIN, y: y - 4, width: 36, height: 4, color: ACCENT });
  y -= 26;
  page.drawText(input.title, { x: MARGIN, y, size: 18, font: bold, color: INK });
  y -= 18;
  page.drawText(input.subtitle, { x: MARGIN, y, size: 11, font: regular, color: MUTED });
  y -= 22;

  if (input.summary && input.summary.length > 0) {
    const colWidth = contentWidth / Math.min(3, input.summary.length);
    input.summary.forEach((s, i) => {
      const col = i % 3;
      if (col === 0 && i > 0) y -= 38;
      const x = MARGIN + col * colWidth;
      page.drawText(s.label, { x, y, size: 8.5, font: regular, color: MUTED });
      page.drawText(fit(s.value, bold, 13, colWidth - 8), { x, y: y - 16, size: 13, font: bold, color: INK });
    });
    y -= 46;
  }

  for (const table of input.tables) {
    const weights = table.columns.map((c) => c.weight ?? 1);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / totalWeight) * contentWidth);
    const rowHeight = 17;

    const drawRow = (cells: readonly (string | number)[], font: PDFFont, size: number, color = INK) => {
      let x = MARGIN;
      cells.forEach((cell, i) => {
        const text = fit(String(cell), font, size, widths[i] - 6);
        const w = font.widthOfTextAtSize(text, size);
        const align = table.columns[i]?.align ?? "left";
        page.drawText(text, { x: align === "right" ? x + widths[i] - w - 3 : x + 3, y: y - 12, size, font, color });
        x += widths[i];
      });
      y -= rowHeight;
    };
    const drawHeader = () => {
      page.drawRectangle({ x: MARGIN, y: y - rowHeight + 2, width: contentWidth, height: rowHeight, color: rgb(0.96, 0.96, 0.99) });
      drawRow(
        table.columns.map((c) => c.label),
        bold,
        8.5,
        MUTED,
      );
    };

    ensure(40 + rowHeight * Math.min(3, table.rows.length + 1));
    page.drawText(table.heading, { x: MARGIN, y: y - 12, size: 12.5, font: bold, color: INK });
    y -= 20;
    if (table.note) {
      page.drawText(fit(table.note, regular, 8.5, contentWidth), { x: MARGIN, y: y - 10, size: 8.5, font: regular, color: MUTED });
      y -= 16;
    }
    drawHeader();
    if (table.rows.length === 0) {
      page.drawText("Kayıt yok.", { x: MARGIN + 3, y: y - 12, size: 9.5, font: regular, color: MUTED });
      y -= rowHeight;
    }
    for (const row of table.rows) {
      if (y - rowHeight < MARGIN + 20) {
        newPage();
        drawHeader();
      }
      drawRow(row, regular, 9.5);
      page.drawLine({ start: { x: MARGIN, y: y + 2 }, end: { x: MARGIN + contentWidth, y: y + 2 }, thickness: 0.5, color: LINE });
    }
    if (table.footer) {
      ensure(rowHeight);
      drawRow(table.footer, bold, 9.5);
    }
    y -= 16;
  }

  // Sayfa altlıkları.
  const pages = pdf.getPages();
  const stamp = input.generatedAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" });
  pages.forEach((p, i) => {
    p.drawText(`${input.subtitle} · Oluşturulma: ${stamp}`, { x: MARGIN, y: 26, size: 7.5, font: regular, color: MUTED });
    const label = `${i + 1} / ${pages.length}`;
    p.drawText(label, { x: PAGE[0] - MARGIN - regular.widthOfTextAtSize(label, 7.5), y: 26, size: 7.5, font: regular, color: MUTED });
  });

  return pdf.save();
}
