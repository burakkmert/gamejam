import { describe, it, expect } from "vitest";
import { parseEnv } from "@/lib/env-schema";

const valid = {
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  S3_ENDPOINT: "http://localhost:9000",
  S3_REGION: "us-east-1",
  S3_ACCESS_KEY: "key",
  S3_SECRET_KEY: "secret",
  S3_BUCKET_PUBLIC: "public",
  S3_BUCKET_PRIVATE: "private",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1025",
  MAIL_FROM: "Game Jam <noreply@gamejam.local>",
};

describe("ortam değişkenleri", () => {
  it("geçerli ayarları kabul eder ve portu sayıya çevirir", () => {
    const env = parseEnv(valid);
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.NODE_ENV).toBe("development");
  });

  it("eksik veritabanı adresinde anlaşılır hata verir", () => {
    const rest = { ...valid, DATABASE_URL: undefined };
    expect(() => parseEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it("geçersiz port ve adresi reddeder", () => {
    expect(() => parseEnv({ ...valid, SMTP_PORT: "abc" })).toThrow(/SMTP_PORT/);
    expect(() => parseEnv({ ...valid, APP_URL: "localhost" })).toThrow(/APP_URL/);
  });
});
