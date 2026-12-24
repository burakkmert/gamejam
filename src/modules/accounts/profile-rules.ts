// Profil düzenleme ve kullanıcı yönetimi kuralları (saf fonksiyonlar; veritabanına dokunmaz).

import { z } from "zod";
import { pageWindow as sharedPageWindow } from "@/lib/pagination";

/** Telefon: boşluk, tire ve parantez atılır; isteğe bağlı + ile 10–15 rakam. Boş bırakılırsa silinir. */
const phoneField = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ""))
  .refine((v) => v === "" || /^\+?\d{10,15}$/.test(v), "Telefon numarası 10–15 rakam olmalı (ör. 05xx xxx xx xx).")
  .transform((v) => (v === "" ? null : v));

/** Öğrenci numarası: yalnızca rakam, 5–15 hane. Boş bırakılırsa silinir. */
const studentNumberField = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{5,15}$/.test(v), "Öğrenci numarası 5–15 rakamdan oluşmalı.")
  .transform((v) => (v === "" ? null : v));

export const profileSchema = z.object({
  name: z.string().trim().min(3, "Adınızı ve soyadınızı girin.").max(100, "En fazla 100 karakter olabilir."),
  phone: phoneField,
  // Alan yalnızca öğrenciye gösterilir; gönderilmezse kayıtlı değer olduğu gibi kalır.
  studentNumber: studentNumberField.optional(),
});

export type ProfileInput = z.infer<typeof profileSchema>;

/* ---------- Kullanıcı listesi (yönetim) ---------- */

export const USERS_PAGE_SIZE = 20;
export const USER_STATUS_FILTERS = { all: "Tümü", active: "Aktif", inactive: "Pasif" } as const;
export type UserStatusFilter = keyof typeof USER_STATUS_FILTERS;

export interface UserListQuery {
  q: string;
  status: UserStatusFilter;
  page: number;
}

/** Adres çubuğundaki ?q=&durum=&sayfa= değerlerini güvenli bir sorguya çevirir; bozuk değerler varsayılana döner. */
export function parseUserListQuery(params: Record<string, string | string[] | undefined>): UserListQuery {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(params.q).trim().slice(0, 100);
  const statusRaw = one(params.durum);
  const status: UserStatusFilter = statusRaw in USER_STATUS_FILTERS ? (statusRaw as UserStatusFilter) : "all";
  const pageNum = Number.parseInt(one(params.sayfa), 10);
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? Math.min(pageNum, 10_000) : 1;
  return { q, status, page };
}

/** Sayfa sayısı ve istenen sayfanın geçerli aralığa sıkıştırılması. */
export function pageWindow(total: number, page: number, size = USERS_PAGE_SIZE) {
  return sharedPageWindow(total, page, size);
}

/** Sayfalama bağlantısı: mevcut filtreleri koruyarak yalnızca sayfayı değiştirir. */
export function userListHref(query: UserListQuery, page: number): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status !== "all") params.set("durum", query.status);
  if (page > 1) params.set("sayfa", String(page));
  const s = params.toString();
  return s ? `/yonetim/kullanicilar?${s}` : "/yonetim/kullanicilar";
}

/* ---------- Pasifleştirme ---------- */

export type DeactivationBlock = "self" | "last-admin";

export const DEACTIVATION_BLOCK_MESSAGES: Record<DeactivationBlock, string> = {
  self: "Kendi hesabınızı pasifleştiremezsiniz.",
  "last-admin": "Sistemdeki son aktif yönetici pasifleştirilemez; önce başka bir yönetici atayın.",
};

/**
 * Pasifleştirme yapılabilir mi? Yönetici kendini kapatamaz (kilitlenme) ve sistemde en az bir aktif
 * yönetici kalmalıdır. Yeniden etkinleştirmede bu kurallar uygulanmaz.
 */
export function deactivationBlock(input: {
  actorId: string;
  targetId: string;
  targetIsAdmin: boolean;
  activeAdminCount: number;
}): DeactivationBlock | null {
  if (input.actorId === input.targetId) return "self";
  if (input.targetIsAdmin && input.activeAdminCount <= 1) return "last-admin";
  return null;
}
