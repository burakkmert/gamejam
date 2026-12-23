// Uygulama genelinde kullanılan hata sınıfları.
// Servis katmanı bu hataları fırlatır; route handler'lar toHttpError() ile
// HTTP cevabına çevirir. Kullanıcıya iç ayrıntı (stack, SQL, dosya yolu) gösterilmez.

export type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Giriş yapılmamış ya da oturum geçersiz. */
export class UnauthorizedError extends AppError {
  constructor(message = "Bu işlem için giriş yapmalısınız.") {
    super("UNAUTHORIZED", 401, message);
  }
}

/** Giriş yapılmış ama yetki yok. */
export class ForbiddenError extends AppError {
  constructor(message = "Bu işlem için yetkiniz yok.") {
    super("FORBIDDEN", 403, message);
  }
}

/**
 * Kayıt yok. Başkasına ait bir kaynağa erişim denemelerinde de kullanılır;
 * böylece kaynağın var olup olmadığı dışarı sızmaz (IDOR koruması).
 */
export class NotFoundError extends AppError {
  constructor(message = "Kayıt bulunamadı.") {
    super("NOT_FOUND", 404, message);
  }
}

/** Girdi kurallara uymuyor. fieldErrors formda alan alan gösterilir. */
export class ValidationError extends AppError {
  constructor(
    message = "Girilen bilgiler geçersiz.",
    public readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super("VALIDATION", 422, message);
  }
}

/** İşlem mevcut durumla çakışıyor (mükerrer başvuru, dolu kontenjan, süresi geçmiş işlem). */
export class ConflictError extends AppError {
  constructor(message = "İşlem mevcut durumla çakışıyor.") {
    super("CONFLICT", 409, message);
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Çok fazla deneme yaptınız. Lütfen biraz sonra tekrar deneyin.") {
    super("RATE_LIMITED", 429, message);
  }
}

export interface HttpErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    fieldErrors?: Record<string, string[]>;
  };
}

/**
 * Herhangi bir hatayı güvenli bir HTTP cevabına çevirir.
 * Beklenmeyen hatalar sunucu loguna yazılır, kullanıcıya genel mesaj döner.
 */
export function toHttpError(
  err: unknown,
  log: (e: unknown) => void = (e) => console.error(e),
): { status: number; body: HttpErrorBody } {
  if (err instanceof AppError) {
    const body: HttpErrorBody = { error: { code: err.code, message: err.message } };
    if (err instanceof ValidationError && Object.keys(err.fieldErrors).length > 0) {
      body.error.fieldErrors = err.fieldErrors;
    }
    return { status: err.status, body };
  }

  log(err);
  return {
    status: 500,
    body: { error: { code: "INTERNAL", message: "Beklenmeyen bir hata oluştu." } },
  };
}
