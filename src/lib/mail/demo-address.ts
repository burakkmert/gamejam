// Örnek verideki hesapların adresleri gamejam.local ve alt alan adlarındadır (ör. ogr.gamejam.local).
// Canlıda (APP_URL https) bu adreslere SMTP'den e-posta gönderilmez: gerçek bir posta kutusu yoktur,
// gönderim yalnızca sağlayıcının itibarını düşürür. Yerelde (http) Mailpit'e gitmeye devam eder.

export const DEMO_MAIL_DOMAIN = "gamejam.local";
export const DEMO_ADDRESS_NOT_SENT = "Demo adresi, gönderilmedi.";

export function isDemoAddress(to: string, appUrl: string): boolean {
  if (!appUrl.toLowerCase().startsWith("https://")) return false;
  const domain = to.trim().toLowerCase().replace(/>$/, "").split("@").at(-1) ?? "";
  return domain === DEMO_MAIL_DOMAIN || domain.endsWith(`.${DEMO_MAIL_DOMAIN}`);
}
