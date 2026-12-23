// E-posta alan adı kontrolü (saf fonksiyonlar).

export function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at === -1 ? "" : email.slice(at + 1).trim().toLowerCase();
}

/**
 * Alan adı tam olarak eşleşmeli. "ogr.balikesir.edu.tr" izinliyse
 * "kotu-ogr.balikesir.edu.tr" ya da "ogr.balikesir.edu.tr.kotu.com" kabul edilmez.
 */
export function isAllowedStudentEmail(email: string, allowedDomains: readonly string[]): boolean {
  const domain = emailDomain(email);
  return domain !== "" && allowedDomains.some((d) => d.toLowerCase() === domain);
}
