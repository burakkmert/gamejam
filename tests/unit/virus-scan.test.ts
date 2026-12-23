import net from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseClamdReply, scanBytes } from "@/lib/storage/virus-scan";

describe("clamd cevabı", () => {
  it("temiz, zararlı ve hatalı cevapları ayırır", () => {
    expect(parseClamdReply("stream: OK\0")).toEqual({ clean: true });
    expect(parseClamdReply("stream: Eicar-Test-Signature FOUND\0")).toEqual({ clean: false, signature: "Eicar-Test-Signature" });
    expect(parseClamdReply("INSTREAM size limit exceeded. ERROR\0")).toEqual({ error: "INSTREAM size limit exceeded. ERROR" });
    expect(parseClamdReply("")).toEqual({ error: "boş cevap" });
  });
});

// Gerçek ClamAV yerine protokolü konuşan sahte bir clamd: içerikte EICAR imzası varsa "FOUND" der.
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
let server: net.Server;
let port = 0;
let received = "";

beforeAll(async () => {
  server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    socket.on("data", (data) => {
      buffer = Buffer.concat([buffer, data]);
      const header = "zINSTREAM\0";
      if (buffer.length < header.length || buffer.subarray(0, header.length).toString() !== header) return;
      let offset = header.length;
      const chunks: Buffer[] = [];
      while (offset + 4 <= buffer.length) {
        const size = buffer.readUInt32BE(offset);
        if (size === 0) {
          received = Buffer.concat(chunks).toString("latin1");
          socket.end(received.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE") ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
          return;
        }
        if (offset + 4 + size > buffer.length) return;
        chunks.push(buffer.subarray(offset + 4, offset + 4 + size));
        offset += 4 + size;
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as net.AddressInfo).port;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("zararlı dosya taraması (kabul testi 19)", () => {
  it("EICAR test dosyasını zararlı bulur", async () => {
    const result = await scanBytes(new TextEncoder().encode(EICAR), { host: "127.0.0.1", port });
    expect(result).toEqual({ clean: false, signature: "Eicar-Test-Signature" });
  });

  it("temiz dosyayı geçirir ve büyük dosyayı parça parça gönderir", async () => {
    const big = new Uint8Array(200 * 1024).fill(65);
    expect(await scanBytes(big, { host: "127.0.0.1", port })).toEqual({ clean: true });
    expect(received.length).toBe(big.length);
  });

  it("tarayıcıya ulaşılamazsa hata döner (yükleme reddedilir, fırlatmaz)", async () => {
    const result = await scanBytes(new Uint8Array([1, 2, 3]), { host: "127.0.0.1", port: 1, timeoutMs: 2000 });
    expect("error" in result).toBe(true);
  });
});
