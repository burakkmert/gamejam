import { describe, it, expect, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  toHttpError,
} from "@/lib/errors";

describe("hata dönüşümü", () => {
  it("uygulama hatalarını kendi durum koduyla döndürür", () => {
    expect(toHttpError(new NotFoundError()).status).toBe(404);
    expect(toHttpError(new ForbiddenError()).status).toBe(403);
    expect(toHttpError(new ConflictError("Bu etkinliğe zaten başvurdunuz.")).body.error).toEqual({
      code: "CONFLICT",
      message: "Bu etkinliğe zaten başvurdunuz.",
    });
  });

  it("alan hatalarını forma iletir", () => {
    const { status, body } = toHttpError(
      new ValidationError(undefined, { email: ["Üniversite e-postası gerekli."] }),
    );
    expect(status).toBe(422);
    expect(body.error.fieldErrors).toEqual({ email: ["Üniversite e-postası gerekli."] });
  });

  it("beklenmeyen hatanın ayrıntısını kullanıcıya göstermez, sunucu loguna yazar", () => {
    const log = vi.fn();
    const secret = new Error("connect ECONNREFUSED postgres://gamejam:sifre@db:5432");
    const { status, body } = toHttpError(secret, log);

    expect(status).toBe(500);
    expect(body.error.message).toBe("Beklenmeyen bir hata oluştu.");
    expect(JSON.stringify(body)).not.toContain("sifre");
    expect(log).toHaveBeenCalledWith(secret);
  });
});
