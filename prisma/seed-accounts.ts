// Örnek verinin (npm run db:seed) açtığı hesaplar. Tek kaynak: seed bu listelerle hesap açar,
// npm run demo:password yalnızca bu listedeki adreslerin şifresini değiştirir (başka hiçbir hesaba dokunmaz).
// Saf veri; birim testlidir.

/** Örnek verideki bütün adresler bu alan adlarındadır; canlıda bu adreslere e-posta gönderilmez. */
export const DEMO_DOMAINS = ["gamejam.local", "ogr.gamejam.local"] as const;

export const demoUsers = [
  { key: "admin", email: "admin@gamejam.local", name: "Sistem Yöneticisi", isSystemAdmin: true },
  { key: "organizer", email: "organizator@gamejam.local", name: "Demo Organizatör" },
  { key: "instructor", email: "egitmen@gamejam.local", name: "Demo Eğitmen" },
  { key: "assistant", email: "yardimci@gamejam.local", name: "Demo Yardımcı Eğitmen" },
  { key: "jury", email: "juri@gamejam.local", name: "Demo Jüri" },
  {
    key: "participant",
    email: "katilimci@ogr.gamejam.local",
    name: "Demo Katılımcı",
    studentNumber: "202700001",
  },
  {
    key: "applicant",
    email: "basvuru@ogr.gamejam.local",
    name: "Demo Başvuru Sahibi",
    studentNumber: "202700002",
  },
  // İlk girişte şifresini değiştirmek zorunda olan hesap (zorunlu şifre değişikliğini göstermek için).
  { key: "newcomer", email: "yeni@gamejam.local", name: "Demo Yeni Hesap", mustChangePassword: true },
] as const;

export const demoApplicants = [
  { n: 1, name: "Deniz Aydın", category: "PROGRAMMER", grade: 2, gpa: 3.4, github: "torvalds", rubric: [4, 4, 4, 5] },
  { n: 2, name: "Ece Kaya", category: "PROGRAMMER", grade: 3, gpa: 3.1, github: null, rubric: [3, 5, 3, 4] },
  { n: 3, name: "Mert Şahin", category: "PROGRAMMER", grade: 4, gpa: 2.8, github: null, rubric: [2, 3, 4, 3] },
  { n: 4, name: "Zeynep Arslan", category: "PROGRAMMER", grade: 1, gpa: 3.7, github: null, rubric: [3, 2, 3, 4] },
  { n: 5, name: "Can Yıldız", category: "DESIGNER", grade: 2, gpa: 3.0, github: null, rubric: [5, 4, 4, 4] },
  { n: 6, name: "Elif Demir", category: "DESIGNER", grade: 3, gpa: 2.9, github: null, rubric: [4, 3, 3, 5] },
] as const;

export const jamPeople = [
  { n: 1, name: "Arda Yılmaz", category: "PROGRAMMER" },
  { n: 2, name: "Zeynep Kaya", category: "PROGRAMMER" },
  { n: 3, name: "Mert Demir", category: "PROGRAMMER" },
  { n: 4, name: "Elif Şahin", category: "PROGRAMMER" },
  { n: 5, name: "Can Öztürk", category: "PROGRAMMER" },
  { n: 6, name: "Deniz Aydın", category: "PROGRAMMER" },
  // Devamı eşiğin altında: takımlara dağıtılmaz.
  { n: 7, name: "Burak Arslan", category: "PROGRAMMER", lowAttendance: true },
  { n: 8, name: "Selin Koç", category: "DESIGNER" },
  { n: 9, name: "Ece Polat", category: "DESIGNER" },
  { n: 10, name: "Kerem Çelik", category: "DESIGNER" },
  { n: 11, name: "İrem Aksoy", category: "DESIGNER", lowAttendance: true },
] as const;

export const applicantEmail = (n: number) => `aday${n}@ogr.gamejam.local`;
export const jamEmail = (n: number) => `jam${n}@ogr.gamejam.local`;

/** Örnek verinin açtığı bütün hesapların adresleri (rol hesapları, adaylar, jam katılımcıları). */
export function seedAccountEmails(): string[] {
  return [...demoUsers.map((u) => u.email), ...demoApplicants.map((a) => applicantEmail(a.n)), ...jamPeople.map((p) => jamEmail(p.n))];
}
