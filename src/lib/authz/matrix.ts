// Yetki matrisi belgesini (docs/permission-matrix.md) koddaki tanımlardan üretir.
// Belge elle yazılmadığı için kodla her zaman aynıdır; bir test bunu denetler.

import {
  EVENT_PERMISSIONS,
  READ_ONLY_PERMISSIONS,
  ROLE_PERMISSIONS,
  SYSTEM_PERMISSIONS,
  type EventPermission,
} from "./permissions";

const ROLE_COLUMNS = [
  ["ORGANIZER", "Organizatör"],
  ["INSTRUCTOR", "Eğitmen"],
  ["ASSISTANT_INSTRUCTOR", "Yrd. eğitmen"],
  ["JURY", "Jüri"],
  ["PARTICIPANT", "Katılımcı"],
  ["APPLICANT", "Başvuru sahibi"],
] as const;

export function renderPermissionMatrix(): string {
  const lines: string[] = [];
  lines.push("# Yetki matrisi");
  lines.push("");
  lines.push(
    "> Bu belge `npm run docs:permissions` komutuyla `src/lib/authz/permissions.ts` dosyasından üretilir. Elle düzenlemeyin.",
  );
  lines.push("");
  lines.push("## Roller");
  lines.push("");
  lines.push("| Rol | Kapsam |");
  lines.push("| --- | --- |");
  lines.push("| Ziyaretçi | Giriş yapmamış kişi. Yalnızca herkese açık sayfaları görür. |");
  lines.push("| Sistem yöneticisi | Tüm etkinliklerde tüm izinler ve sistem geneli işlemler. |");
  lines.push("| Etkinlik rolleri | Her etkinlik için ayrı atanır. Bir kişinin aynı etkinlikte birden fazla rolü olabilir; izinleri birleşir. |");
  lines.push("");
  lines.push("## Etkinlik izinleri");
  lines.push("");
  lines.push("✓ = izin var. Arşiv sütunu, arşivlenmiş etkinlikte bu iznin kullanılıp kullanılamayacağını gösterir.");
  lines.push("");
  lines.push(`| İzin | Açıklama | ${ROLE_COLUMNS.map(([, label]) => label).join(" | ")} | Arşivde |`);
  lines.push(`| --- | --- | ${ROLE_COLUMNS.map(() => ":---:").join(" | ")} | :---: |`);
  for (const [permission, description] of Object.entries(EVENT_PERMISSIONS) as [EventPermission, string][]) {
    const cells = ROLE_COLUMNS.map(([role]) => (ROLE_PERMISSIONS[role].includes(permission) ? "✓" : ""));
    const archive = READ_ONLY_PERMISSIONS.has(permission) ? "✓" : "";
    lines.push(`| \`${permission}\` | ${description} | ${cells.join(" | ")} | ${archive} |`);
  }
  lines.push("");
  lines.push("## Sistem izinleri");
  lines.push("");
  lines.push("Yalnızca sistem yöneticisinde bulunur.");
  lines.push("");
  lines.push("| İzin | Açıklama |");
  lines.push("| --- | --- |");
  for (const [permission, description] of Object.entries(SYSTEM_PERMISSIONS)) {
    lines.push(`| \`${permission}\` | ${description} |`);
  }
  lines.push("");
  lines.push("## Kurallar");
  lines.push("");
  lines.push("1. Bütün kontroller sunucuda yapılır. Arayüzde bir düğmenin gizlenmesi güvenlik önlemi sayılmaz.");
  lines.push("2. Bir etkinlikte hiçbir rolü olmayan kişi o etkinliğe ait bir adrese girerse 404 alır; etkinliğin varlığı bile sızmaz.");
  lines.push("3. Etkinlikte rolü olan ama gerekli izni olmayan kişi 403 alır.");
  lines.push("4. Kişiye ait kayıtlarda (başvuru, hakediş, jüri puanı, takım teslimi) sahiplik de kontrol edilir. Başkasının kaydına erişim denemesi 404 döner.");
  lines.push("5. Arşivlenmiş etkinlikte yalnızca okuma izinleri çalışır; geçmiş yılların verisi değiştirilemez.");
  lines.push("6. Organizatör jüri puanı veremez ve katılımcı adına teslim yapamaz; görevler ayrılığı korunur.");
  lines.push("");
  return lines.join("\n");
}
