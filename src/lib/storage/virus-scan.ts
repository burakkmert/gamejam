// Zararlı dosya taraması (ClamAV, clamd INSTREAM protokolü). Kabul testi 19.
// - CLAMAV_HOST verilmişse her yükleme depolamaya yazılmadan önce taranır.
// - Zararlı içerik bulunursa yükleme reddedilir.
// - Tarayıcıya ulaşılamazsa yükleme yine reddedilir ("kapalıyken güvenli"): taranmamış dosya kabul edilmez.
// - CLAMAV_HOST yoksa (ör. birim testler, CI) tarama atlanır.

import net from "node:net";
import { ValidationError } from "@/lib/errors";

export type ScanResult = { clean: true } | { clean: false; signature: string } | { error: string };

/** clamd cevabını yorumlar: "stream: OK" ya da "stream: <imza> FOUND". */
export function parseClamdReply(reply: string): ScanResult {
  const text = reply.replace(/\0/g, "").trim();
  if (/^stream: OK$/.test(text)) return { clean: true };
  const found = text.match(/^stream: (.+) FOUND$/);
  if (found) return { clean: false, signature: found[1] };
  return { error: text || "boş cevap" };
}

const CHUNK = 64 * 1024;

/** Baytları clamd'ye gönderir. Ağ hatası ya da zaman aşımında { error } döner, fırlatmaz. */
export function scanBytes(bytes: Uint8Array, opts: { host: string; port: number; timeoutMs?: number }): Promise<ScanResult> {
  return new Promise((resolve) => {
    let reply = "";
    let settled = false;
    const done = (result: ScanResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };
    const socket = net.createConnection({ host: opts.host, port: opts.port });
    socket.setTimeout(opts.timeoutMs ?? 30_000, () => done({ error: "zaman aşımı" }));
    socket.on("error", (err) => done({ error: err.message }));
    socket.on("data", (data) => {
      reply += data.toString("utf8");
      if (reply.includes("\0")) done(parseClamdReply(reply));
    });
    socket.on("end", () => done(parseClamdReply(reply)));
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let offset = 0; offset < bytes.length; offset += CHUNK) {
        const chunk = bytes.subarray(offset, offset + CHUNK);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length, 0);
        socket.write(size);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4)); // uzunluğu 0 olan parça: akış bitti
    });
  });
}

export function scannerConfig(): { host: string; port: number } | null {
  const host = process.env.CLAMAV_HOST;
  if (!host) return null;
  return { host, port: Number(process.env.CLAMAV_PORT ?? 3310) };
}

/** Dosya temiz değilse ya da taranamadıysa alan hatasıyla reddeder. */
export async function assertClean(bytes: Uint8Array, field: string): Promise<void> {
  const config = scannerConfig();
  if (!config) return;
  const result = await scanBytes(bytes, config);
  if ("error" in result) {
    console.error("Virüs taraması yapılamadı:", result.error);
    throw new ValidationError("Dosya güvenlik taraması şu an yapılamıyor; lütfen biraz sonra tekrar deneyin.", {
      [field]: ["Dosya taranamadı."],
    });
  }
  if (!result.clean) {
    console.warn("Zararlı dosya reddedildi:", result.signature);
    throw new ValidationError("Dosyada zararlı içerik bulundu; yükleme reddedildi.", { [field]: ["Zararlı içerik bulundu."] });
  }
}
