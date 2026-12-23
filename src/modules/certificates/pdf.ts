// Sertifika PDF'i (pdf-lib). Türkçe karakterler için DejaVu Sans gömülür (assets/fonts, serbest lisans).
// QR kod belgenin herkese açık doğrulama adresini taşır.

import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";

export interface CertificatePdfInput {
  title: string;
  body: string;
  recipient: string;
  eventName: string;
  number: string;
  issuedAt: string;
  verifyUrl: string;
  signers: { name: string; title: string }[];
  background: { bytes: Uint8Array; mime: string } | null;
}

let fonts: Promise<[Uint8Array, Uint8Array]> | null = null;
function loadFonts() {
  const dir = path.join(process.cwd(), "assets", "fonts");
  fonts ??= Promise.all([readFile(path.join(dir, "DejaVuSans.ttf")), readFile(path.join(dir, "DejaVuSans-Bold.ttf"))]);
  return fonts;
}

/** Metni verilen genişliğe sığacak satırlara böler. */
function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

function centered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = rgb(0.1, 0.1, 0.12)) {
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: (page.getWidth() - width) / 2, y, size, font, color });
}

export async function renderCertificatePdf(input: CertificatePdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${input.title} — ${input.recipient}`);
  pdf.setProducer("Game Jam Platformu");
  const [regularBytes, boldBytes] = await loadFonts();
  const regular = await pdf.embedFont(regularBytes, { subset: true });
  const bold = await pdf.embedFont(boldBytes, { subset: true });

  const page = pdf.addPage([842, 595]); // A4 yatay
  const { width, height } = page.getSize();

  if (input.background) {
    const image =
      input.background.mime === "image/png"
        ? await pdf.embedPng(input.background.bytes)
        : input.background.mime === "image/jpeg"
          ? await pdf.embedJpg(input.background.bytes)
          : null;
    if (image) page.drawImage(image, { x: 0, y: 0, width, height });
  } else {
    page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: rgb(0.06, 0.46, 0.43), borderWidth: 3 });
  }

  centered(page, input.eventName, height - 110, regular, 16, rgb(0.3, 0.3, 0.35));
  centered(page, input.title, height - 165, bold, 36);
  centered(page, input.recipient, height - 235, bold, 28, rgb(0.06, 0.46, 0.43));

  let y = height - 285;
  for (const line of wrap(input.body, regular, 15, width - 220)) {
    centered(page, line, y, regular, 15);
    y -= 22;
  }

  const signers = input.signers.filter((s) => s.name);
  signers.forEach((s, i) => {
    const x = signers.length === 1 ? width / 2 : i === 0 ? width / 3 : (2 * width) / 3;
    page.drawLine({ start: { x: x - 90, y: 120 }, end: { x: x + 90, y: 120 }, thickness: 0.8, color: rgb(0.4, 0.4, 0.45) });
    const nameWidth = bold.widthOfTextAtSize(s.name, 12);
    page.drawText(s.name, { x: x - nameWidth / 2, y: 102, size: 12, font: bold });
    const titleWidth = regular.widthOfTextAtSize(s.title, 10);
    page.drawText(s.title, { x: x - titleWidth / 2, y: 88, size: 10, font: regular, color: rgb(0.35, 0.35, 0.4) });
  });

  const qr = await pdf.embedPng(await QRCode.toBuffer(input.verifyUrl, { margin: 1, width: 240 }));
  page.drawImage(qr, { x: width - 130, y: 40, width: 80, height: 80 });
  page.drawText(`Belge No: ${input.number}`, { x: 50, y: 58, size: 10, font: regular });
  page.drawText(`Tarih: ${input.issuedAt}`, { x: 50, y: 44, size: 10, font: regular });
  page.drawText(`Doğrulama: ${input.verifyUrl}`, { x: 50, y: 30, size: 8, font: regular, color: rgb(0.35, 0.35, 0.4) });

  return pdf.save();
}
