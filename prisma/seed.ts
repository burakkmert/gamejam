// Geliştirme ve demo için örnek veri. Tamamen sentetiktir, gerçek öğrenci verisi içermez.
// Kaç kez çalıştırılırsa çalıştırılsın aynı kayıtları ikinci kez eklemez (upsert).

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  PrismaClient,
  type EventPhaseType,
  type EventRole,
  type EventStatus,
} from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import { DEFAULT_SCORING_CONFIG } from "../src/modules/applications/scoring/types";
import { createHash } from "node:crypto";
import { putObject } from "../src/lib/storage/s3";
import { strToU8, zipSync } from "fflate";
import { extractHtml5Game } from "../src/modules/games/extract";
import { generateTeams, seededRng, type Candidate } from "../src/modules/teams/rules";
import { DEFAULT_DEMO_PASSWORD, seedBlocker } from "./seed-guard";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

/** Bugünden n gün sonrası (negatifse öncesi). Tarihler seed'in çalıştığı güne göre ayarlanır. */
const days = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

// ── Fakülte ve bölümler ─────────────────────────────────────────

const faculties: Record<string, string[]> = {
  "Mühendislik Fakültesi": [
    "Bilgisayar Mühendisliği",
    "Elektrik-Elektronik Mühendisliği",
    "Endüstri Mühendisliği",
  ],
  "Fen-Edebiyat Fakültesi": ["Matematik", "Fizik"],
  "Mimarlık Fakültesi": ["Mimarlık"],
};

async function seedFaculties() {
  for (const [facultyName, departments] of Object.entries(faculties)) {
    const faculty = await prisma.faculty.upsert({
      where: { name: facultyName },
      update: {},
      create: { name: facultyName },
    });
    for (const name of departments) {
      await prisma.department.upsert({
        where: { facultyId_name: { facultyId: faculty.id, name } },
        update: {},
        create: { name, facultyId: faculty.id },
      });
    }
  }
}

// ── Demo hesaplar ───────────────────────────────────────────────

const demoUsers = [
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

type DemoKey = (typeof demoUsers)[number]["key"];

async function seedUsers(): Promise<Record<DemoKey, string>> {
  // Demo şifresi .env içindeki DEMO_PASSWORD'den okunur; yoksa yerel geliştirme için varsayılan kullanılır.
  const password = process.env.DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD;
  const passwordHash = await hashPassword(password);

  const ids = {} as Record<DemoKey, string>;
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        name: u.name,
        passwordHash,
        emailVerifiedAt: new Date(),
        isSystemAdmin: "isSystemAdmin" in u ? u.isSystemAdmin : false,
        studentNumber: "studentNumber" in u ? u.studentNumber : null,
        mustChangePassword: "mustChangePassword" in u ? u.mustChangePassword : false,
      },
    });
    ids[u.key] = user.id;
  }
  return ids;
}

// ── Etkinlikler ─────────────────────────────────────────────────

interface DemoEvent {
  slug: string;
  name: string;
  year: number;
  status: EventStatus;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  phases: Record<EventPhaseType, [number, number]>;
  roles: [DemoKey, EventRole][];
}

const demoEvents: DemoEvent[] = [
  {
    // Başvuru aşamasında olan etkinlik
    slug: "kamp-2027-bahar",
    name: "Oyun Geliştirme Kampı 2027 Bahar",
    year: 2027,
    status: "PUBLISHED",
    description: "Programcı ve tasarımcıların birlikte oyun geliştirdiği eğitim kampı ve Game Jam.",
    primaryColor: "#6D28D9",
    secondaryColor: "#F59E0B",
    phases: {
      APPLICATION: [-7, 14],
      TRAINING: [21, 35],
      COMPETITION: [36, 38],
      RESULTS: [40, 40],
    },
    roles: [
      ["organizer", "ORGANIZER"],
      ["applicant", "APPLICANT"],
    ],
  },
  {
    // Yarışma aşamasında olan etkinlik
    slug: "jam-2026-guz",
    name: "Game Jam 2026 Güz",
    year: 2026,
    status: "PUBLISHED",
    description: "Güz dönemi kampı: eğitimler tamamlandı, takımlar yarışıyor.",
    primaryColor: "#0F766E",
    secondaryColor: "#E11D48",
    phases: {
      APPLICATION: [-60, -40],
      TRAINING: [-30, -5],
      COMPETITION: [-1, 2],
      RESULTS: [4, 4],
    },
    roles: [
      ["organizer", "ORGANIZER"],
      ["instructor", "INSTRUCTOR"],
      ["assistant", "ASSISTANT_INSTRUCTOR"],
      ["jury", "JURY"],
      ["participant", "PARTICIPANT"],
    ],
  },
  {
    // Tamamlanmış ve arşivlenmiş etkinlik
    slug: "jam-2025",
    name: "Game Jam 2025",
    year: 2025,
    status: "ARCHIVED",
    description: "Tamamlanmış etkinlik; arşiv sayfası için örnek.",
    primaryColor: "#1D4ED8",
    secondaryColor: "#FACC15",
    phases: {
      APPLICATION: [-400, -380],
      TRAINING: [-370, -350],
      COMPETITION: [-345, -343],
      RESULTS: [-340, -340],
    },
    roles: [
      ["organizer", "ORGANIZER"],
      ["instructor", "INSTRUCTOR"],
      ["jury", "JURY"],
      ["participant", "PARTICIPANT"],
    ],
  },
];

async function seedEvents(users: Record<DemoKey, string>) {
  for (const e of demoEvents) {
    const event = await prisma.event.upsert({
      where: { slug: e.slug },
      update: {},
      create: {
        slug: e.slug,
        name: e.name,
        year: e.year,
        status: e.status,
        description: e.description,
        location: "Balıkesir Üniversitesi Çağış Yerleşkesi",
        contactEmail: "gamejam@gamejam.local",
        rules:
          "Takımlar etkinlik süresince birlikte çalışır.\nOyunlar yarışma aşaması bitmeden teslim edilmelidir.\nHazır oyun şablonu kullanılabilir; kullanılan varlıkların kaynağı belirtilmelidir.",
        archivedAt: e.status === "ARCHIVED" ? days(-330) : null,
      },
    });

    await prisma.eventSettings.upsert({
      where: { eventId: event.id },
      update: {},
      create: {
        eventId: event.id,
        allowedEmailDomain: "ogr.gamejam.local",
        scoringWeights: DEFAULT_SCORING_CONFIG.weights,
      },
    });

    for (const [type, [start, end]] of Object.entries(e.phases) as [
      EventPhaseType,
      [number, number],
    ][]) {
      await prisma.eventPhase.upsert({
        where: { eventId_type: { eventId: event.id, type } },
        update: {},
        create: { eventId: event.id, type, startsAt: days(start), endsAt: days(end) },
      });
    }

    const theme = await prisma.eventTheme.upsert({
      where: { eventId_version: { eventId: event.id, version: 1 } },
      update: {},
      create: {
        eventId: event.id,
        version: 1,
        primaryColor: e.primaryColor,
        secondaryColor: e.secondaryColor,
        fontFamily: "Inter",
        homeLayout: ["hero", "countdown", "about", "trainers", "sponsors", "faq"],
        createdById: users.organizer,
        publishedAt: new Date(),
      },
    });
    if (event.activeThemeId === null) {
      await prisma.event.update({ where: { id: event.id }, data: { activeThemeId: theme.id } });
    }

    if ((await prisma.eventSponsor.count({ where: { eventId: event.id } })) === 0) {
      await prisma.eventSponsor.createMany({
        data: [
          { eventId: event.id, name: "Demo Teknoloji A.Ş.", url: "https://example.com", tier: "Ana sponsor", order: 0 },
          { eventId: event.id, name: "Demo Oyun Stüdyosu", tier: "Destekçi", order: 1 },
        ],
      });
    }
    if ((await prisma.eventFaq.count({ where: { eventId: event.id } })) === 0) {
      await prisma.eventFaq.createMany({
        data: [
          {
            eventId: event.id,
            question: "Kimler başvurabilir?",
            answer: "Üniversitemizin öğrenci e-posta adresine sahip tüm öğrenciler başvurabilir.",
            order: 0,
          },
          {
            eventId: event.id,
            question: "Oyun geliştirme deneyimi gerekli mi?",
            answer: "Hayır. Eğitim aşamasında temel konular anlatılır.",
            order: 1,
          },
        ],
      });
    }

    if ((await prisma.applicationFormField.count({ where: { eventId: event.id } })) === 0) {
      await prisma.applicationFormField.createMany({
        data: [
          {
            eventId: event.id,
            label: "Kendi dizüstü bilgisayarınızı getirebilecek misiniz?",
            type: "SELECT",
            required: true,
            options: ["Evet", "Hayır"],
            order: 0,
          },
          {
            eventId: event.id,
            label: "Birlikte takım olmak istediğiniz biri var mı?",
            type: "TEXT",
            required: false,
            order: 1,
          },
        ],
      });
    }

    for (const [userKey, role] of e.roles) {
      await prisma.eventRoleAssignment.upsert({
        where: { eventId_userId_role: { eventId: event.id, userId: users[userKey], role } },
        update: {},
        create: { eventId: event.id, userId: users[userKey], role, createdById: users.admin },
      });
    }
  }
}

// ── Örnek başvurular (değerlendirme ve seçim ekranlarını denemek için) ──

/** Geçerli, tek sayfalık küçük bir PDF. */
const DEMO_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

const demoApplicants = [
  { n: 1, name: "Deniz Aydın", category: "PROGRAMMER", grade: 2, gpa: 3.4, github: "torvalds", rubric: [4, 4, 4, 5] },
  { n: 2, name: "Ece Kaya", category: "PROGRAMMER", grade: 3, gpa: 3.1, github: null, rubric: [3, 5, 3, 4] },
  { n: 3, name: "Mert Şahin", category: "PROGRAMMER", grade: 4, gpa: 2.8, github: null, rubric: [2, 3, 4, 3] },
  { n: 4, name: "Zeynep Arslan", category: "PROGRAMMER", grade: 1, gpa: 3.7, github: null, rubric: [3, 2, 3, 4] },
  { n: 5, name: "Can Yıldız", category: "DESIGNER", grade: 2, gpa: 3.0, github: null, rubric: [5, 4, 4, 4] },
  { n: 6, name: "Elif Demir", category: "DESIGNER", grade: 3, gpa: 2.9, github: null, rubric: [4, 3, 3, 5] },
] as const;

async function seedApplications(users: Record<DemoKey, string>) {
  const event = await prisma.event.findUniqueOrThrow({ where: { slug: "kamp-2027-bahar" } });
  if ((await prisma.application.count({ where: { eventId: event.id } })) > 0) return;

  try {
    await putObject("PRIVATE", "transcript/demo/ornek-transkript.pdf", DEMO_PDF, "application/pdf");
  } catch {
    console.warn("Depolamaya ulaşılamadı; örnek başvurular eklenmedi. (npm run storage:init sonrası seed'i tekrar çalıştırın)");
    return;
  }

  const departments = await prisma.department.findMany({ orderBy: { name: "asc" } });
  const passwordHash = await hashPassword(process.env.DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD);
  const pastEvent = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2025" } });

  for (const a of demoApplicants) {
    const email = `aday${a.n}@ogr.gamejam.local`;
    const studentNumber = `20270010${a.n}`;
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name: a.name, passwordHash, emailVerifiedAt: new Date(), studentNumber },
    });
    const file = await prisma.fileObject.create({
      data: {
        bucket: "PRIVATE",
        storageKey: `transcript/demo/${a.n}-${Date.now()}.pdf`,
        originalName: "ornek-transkript.pdf",
        mimeType: "application/pdf",
        sizeBytes: DEMO_PDF.length,
        sha256: createHash("sha256").update(DEMO_PDF).digest("hex"),
        uploadedById: user.id,
        eventId: event.id,
      },
    });
    // Tüm örnek dosyalar aynı PDF'i gösterir.
    await putObject("PRIVATE", file.storageKey, DEMO_PDF, "application/pdf");
    const department = departments[a.n % departments.length];
    const application = await prisma.application.create({
      data: {
        eventId: event.id,
        userId: user.id,
        category: a.category,
        fullName: a.name,
        studentNumber,
        phone: `0555000000${a.n}`,
        facultyId: department.facultyId,
        departmentId: department.id,
        grade: a.grade,
        gpa: a.gpa,
        githubUrl: a.github ? `https://github.com/${a.github}` : null,
        motivation: "Oyun geliştirmeyi öğrenmek ve bir takımla oyun çıkarmak istiyorum.",
        transcriptFileId: file.id,
      },
    });
    await prisma.eventRoleAssignment.upsert({
      where: { eventId_userId_role: { eventId: event.id, userId: user.id, role: "APPLICANT" } },
      update: {},
      create: { eventId: event.id, userId: user.id, role: "APPLICANT" },
    });
    const [portfolio, experience, tech, motivation] = a.rubric;
    await prisma.applicationReview.create({
      data: { applicationId: application.id, reviewerId: users.organizer, portfolio, experience, tech, motivation },
    });

    // 3 numaralı aday geçen yıl reddedilmişti: "önceki ret" bonusunu gösterir (kabul testi 03).
    if (a.n === 3) {
      const pastFile = await prisma.fileObject.create({
        data: {
          bucket: "PRIVATE",
          storageKey: `transcript/demo/past-${Date.now()}.pdf`,
          originalName: "eski-transkript.pdf",
          mimeType: "application/pdf",
          sizeBytes: DEMO_PDF.length,
          sha256: createHash("sha256").update(DEMO_PDF).digest("hex"),
          uploadedById: user.id,
          eventId: pastEvent.id,
        },
      });
      await prisma.application.create({
        data: {
          eventId: pastEvent.id,
          userId: user.id,
          category: "PROGRAMMER",
          status: "REJECTED",
          fullName: a.name,
          studentNumber,
          phone: `0555000000${a.n}`,
          facultyId: department.facultyId,
          departmentId: department.id,
          grade: 3,
          gpa: 2.7,
          transcriptFileId: pastFile.id,
        },
      });
    }
  }
}

// ── Eğitim oturumları ve yoklama (Game Jam 2026 Güz) ───────────

async function seedTrainings(users: Record<DemoKey, string>) {
  const event = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  if ((await prisma.trainingSession.count({ where: { eventId: event.id } })) > 0) return;

  const hour = 60 * 60 * 1000;
  const at = (dayOffset: number, h: number) => {
    const d = days(dayOffset);
    d.setUTCHours(h - 3, 0, 0, 0); // Türkiye saati
    return d;
  };
  const now = Date.now();
  const sessions = [
    { title: "Oyun motoruna giriş: Godot", start: at(-25, 10), hours: 3, status: "PRESENT" as const },
    { title: "2D sanat ve sprite hazırlama", start: at(-18, 10), hours: 3, status: "LATE" as const },
    { title: "Oyun tasarımı ve seviye kurgusu", start: at(-11, 10), hours: 3, status: "ABSENT" as const },
    // QR yoklamayı denemek için şu an süren oturum
    { title: "Ek atölye: oyunu yayına hazırlama", start: new Date(now - 30 * 60 * 1000), hours: 2, status: null },
  ];

  for (const s of sessions) {
    const endsAt = new Date(s.start.getTime() + s.hours * hour);
    const session = await prisma.trainingSession.create({
      data: {
        eventId: event.id,
        title: s.title,
        description: "Uygulamalı oturum; bilgisayarınızı getirin.",
        location: "Mühendislik Fakültesi, Lab 3",
        startsAt: s.start,
        endsAt,
        plannedMinutes: s.hours * 60,
        staff: {
          create: [
            { userId: users.instructor, role: "INSTRUCTOR" },
            { userId: users.assistant, role: "ASSISTANT" },
          ],
        },
      },
    });
    if (s.status) {
      const record = await prisma.attendanceRecord.create({
        data: { sessionId: session.id, userId: users.participant, status: s.status, method: "MANUAL", recordedById: users.instructor },
      });
      await prisma.attendanceChangeLog.create({
        data: { recordId: record.id, newStatus: s.status, method: "MANUAL", changedById: users.instructor },
      });
    }
  }

  const first = await prisma.trainingSession.findFirstOrThrow({ where: { eventId: event.id }, orderBy: { startsAt: "asc" } });
  await prisma.trainingMaterial.create({
    data: { sessionId: first.id, title: "Godot belgeleri", url: "https://docs.godotengine.org", uploadedById: users.instructor },
  });
  await prisma.trainingQuestion.create({
    data: {
      sessionId: first.id,
      askedById: users.participant,
      body: "Sahne ağacında düğümleri nasıl yeniden kullanırız?",
      answer: "Düğümü ayrı bir sahne olarak kaydedip örnekleyebilirsiniz (instance).",
      answeredById: users.instructor,
      answeredAt: new Date(),
    },
  });
}

async function seedPayoutsAndCreative(users: Record<DemoKey, string>) {
  // Tüm etkinliklere varsayılan yaratıcı girdi türleri: iki kavram, iki renk, bir cümle.
  for (const event of await prisma.event.findMany({ select: { id: true } })) {
    if ((await prisma.creativeInputType.count({ where: { eventId: event.id } })) > 0) continue;
    await prisma.creativeInputType.createMany({
      data: [
        { eventId: event.id, kind: "CONCEPT", label: "Kavram", count: 2, order: 0 },
        { eventId: event.id, kind: "COLOR", label: "Renk", count: 2, order: 1 },
        { eventId: event.id, kind: "SENTENCE", label: "Cümle", count: 1, order: 2 },
      ],
    });
  }

  const event = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  if ((await prisma.rateCard.count({ where: { eventId: event.id } })) > 0) return;

  await prisma.rateCard.createMany({
    data: [
      { eventId: event.id, role: "INSTRUCTOR", hourlyRate: 750, note: "Genel eğitmen tarifesi" },
      { eventId: event.id, role: "ASSISTANT", hourlyRate: 400, note: "Genel yardımcı eğitmen tarifesi" },
    ],
  });

  // İlk iki biten oturum: biri ödendi, biri onaylı. Üçüncüsü onay bekliyor.
  const past = await prisma.trainingSession.findMany({
    where: { eventId: event.id, endsAt: { lt: new Date() } },
    include: { staff: true },
    orderBy: { startsAt: "asc" },
  });
  const rates = { INSTRUCTOR: 750, ASSISTANT: 400 } as const;
  for (const [index, session] of past.entries()) {
    const minutes = index === 1 ? session.plannedMinutes - 30 : session.plannedMinutes;
    await prisma.trainingSession.update({ where: { id: session.id }, data: { actualMinutes: minutes } });
    for (const staff of session.staff) {
      const approved = index < 2;
      const rate = rates[staff.role];
      await prisma.payout.create({
        data: {
          eventId: event.id,
          sessionId: session.id,
          userId: staff.userId,
          role: staff.role,
          minutes,
          status: index === 0 ? "PAID" : approved ? "APPROVED" : "PENDING",
          hourlyRate: approved ? rate : null,
          amount: approved ? Math.round((minutes / 60) * rate * 100) / 100 : null,
          approvedAt: approved ? new Date() : null,
          approvedById: approved ? users.organizer : null,
          paidAt: index === 0 ? new Date() : null,
          paymentNote: index === 0 ? "Havale, dekont 2026-001" : "",
        },
      });
    }
  }

  // Katılımcının örnek girdileri (yalnızca kendisi görür).
  const types = await prisma.creativeInputType.findMany({ where: { eventId: event.id } });
  const byKind = (kind: "CONCEPT" | "COLOR" | "SENTENCE") => types.find((t) => t.kind === kind)!.id;
  await prisma.creativeInput.createMany({
    data: [
      { eventId: event.id, userId: users.participant, typeId: byKind("CONCEPT"), position: 1, value: "zaman döngüsü" },
      { eventId: event.id, userId: users.participant, typeId: byKind("COLOR"), position: 1, value: "#FF8800" },
      { eventId: event.id, userId: users.participant, typeId: byKind("SENTENCE"), position: 1, value: "Işıklar söndüğünde gölgeler konuşmaya başlar." },
    ],
  });
}

// ── Takımlar ve Game Jam (Game Jam 2026 Güz) ───────────────────

const jamPeople = [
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

async function seedTeamsAndJam(users: Record<DemoKey, string>) {
  const event = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  if ((await prisma.team.count({ where: { eventId: event.id } })) > 0) return;

  const settings = { teamCount: 3, programmersPerTeam: 2, designersPerTeam: 1, maxTeamSize: 4 };
  // Demo katılımcının devamı %67; eşik %60 olduğu için "eşiğe yakın" görünür ama takıma girer.
  await prisma.eventSettings.update({ where: { eventId: event.id }, data: { ...settings, attendanceThreshold: 0.6 } });

  const passwordHash = await hashPassword(process.env.DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD);
  const departments = await prisma.department.findMany({ orderBy: { name: "asc" } });
  const sessions = await prisma.trainingSession.findMany({
    where: { eventId: event.id, endsAt: { lt: new Date() } },
    orderBy: { startsAt: "asc" },
  });

  const people: { userId: string; name: string; category: "PROGRAMMER" | "DESIGNER"; low: boolean; n: number }[] = [
    { userId: users.participant, name: "Demo Katılımcı", category: "PROGRAMMER", low: false, n: 0 },
  ];
  for (const p of jamPeople) {
    const email = `jam${p.n}@ogr.gamejam.local`;
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name: p.name, passwordHash, emailVerifiedAt: new Date(), studentNumber: `20260020${String(p.n).padStart(2, "0")}` },
    });
    await prisma.eventRoleAssignment.upsert({
      where: { eventId_userId_role: { eventId: event.id, userId: user.id, role: "PARTICIPANT" } },
      update: {},
      create: { eventId: event.id, userId: user.id, role: "PARTICIPANT" },
    });
    people.push({ userId: user.id, name: p.name, category: p.category, low: "lowAttendance" in p, n: p.n });
    for (const [i, session] of sessions.entries()) {
      const status = "lowAttendance" in p && i > 0 ? "ABSENT" : "PRESENT";
      await prisma.attendanceRecord.create({
        data: { sessionId: session.id, userId: user.id, status, method: "MANUAL", recordedById: users.instructor },
      });
    }
  }

  // Katılım onayı (CONFIRMED başvuru): takım dağıtımında kategori buradan okunur.
  for (const p of people) {
    const department = departments[p.n % departments.length];
    const key = `transcript/demo/jam-${p.n}-${Date.now()}.pdf`;
    try {
      await putObject("PRIVATE", key, DEMO_PDF, "application/pdf");
    } catch {
      // Depolama yoksa da kayıt oluşur; yalnızca transkript indirilemez.
    }
    const file = await prisma.fileObject.create({
      data: {
        bucket: "PRIVATE",
        storageKey: key,
        originalName: "ornek-transkript.pdf",
        mimeType: "application/pdf",
        sizeBytes: DEMO_PDF.length,
        sha256: createHash("sha256").update(DEMO_PDF).digest("hex"),
        uploadedById: p.userId,
        eventId: event.id,
      },
    });
    await prisma.application.create({
      data: {
        eventId: event.id,
        userId: p.userId,
        category: p.category,
        status: "CONFIRMED",
        fullName: p.name,
        studentNumber: `20260030${String(p.n).padStart(2, "0")}`,
        phone: `05550001${String(p.n).padStart(3, "0")}`,
        facultyId: department.facultyId,
        departmentId: department.id,
        grade: 2 + (p.n % 3),
        gpa: 3.1,
        motivation: "Takımla oyun geliştirmek istiyorum.",
        transcriptFileId: file.id,
        decidedAt: days(-35),
        decidedById: users.organizer,
      },
    });
  }

  const candidates: Candidate[] = people.filter((p) => !p.low).map((p) => ({ userId: p.userId, name: p.name, category: p.category }));
  const result = generateTeams(candidates, settings, seededRng(2026));
  if (!result.ok) throw new Error(result.error);
  const run = await prisma.teamGenerationRun.create({
    data: { eventId: event.id, status: "APPLIED", settings, result: JSON.parse(JSON.stringify(result.teams)), createdById: users.organizer, appliedAt: new Date() },
  });
  const names = ["Piksel Korsanları", "Bug Avcıları", "Kayıp Sprite"];
  let demoTeamId = "";
  for (const [i, t] of result.teams.entries()) {
    const hasDemo = t.members.some((m) => m.userId === users.participant);
    const team = await prisma.team.create({
      data: {
        eventId: event.id,
        name: names[i] ?? t.name,
        runId: run.id,
        githubUrl: hasDemo ? "https://github.com/ornek-takim/dongu-oyunu" : null,
        members: { create: t.members.map((m) => ({ eventId: event.id, userId: m.userId, category: m.category })) },
      },
    });
    if (hasDemo) demoTeamId = team.id;
  }

  const demoTeam = await prisma.team.findUniqueOrThrow({ where: { id: demoTeamId }, include: { members: true } });
  const mate = demoTeam.members.find((m) => m.userId !== users.participant)?.userId ?? users.participant;
  await prisma.teamTask.createMany({
    data: [
      { teamId: demoTeam.id, title: "Oyun fikrini netleştir", status: "DONE", assigneeId: users.participant, createdById: users.participant },
      { teamId: demoTeam.id, title: "Karakter hareketi ve zıplama", status: "DOING", assigneeId: users.participant, createdById: users.participant },
      { teamId: demoTeam.id, title: "Ana karakter sprite'ları", status: "DOING", assigneeId: mate, createdById: users.participant },
      { teamId: demoTeam.id, title: "Ses efektleri", status: "TODO", createdById: users.participant },
    ],
  });
  await prisma.devlog.create({
    data: {
      teamId: demoTeam.id,
      authorId: users.participant,
      title: "1. gün: fikir belli oldu",
      body: "Temayı zaman döngüsü üzerine kurduk. Oyuncu her öldüğünde bir önceki denemesinin gölgesiyle birlikte oynuyor.",
    },
  });
  await prisma.supportTicket.create({
    data: {
      eventId: event.id,
      teamId: demoTeam.id,
      openedById: users.participant,
      title: "Çarpışma algılama çalışmıyor",
      body: "Karakter platformların içinden geçiyor. CollisionShape2D ayarlarında neyi kaçırıyor olabiliriz?",
    },
  });
  await prisma.supportTicket.create({
    data: {
      eventId: event.id,
      teamId: demoTeam.id,
      openedById: mate,
      title: "Sprite sayfası nasıl dışa aktarılır?",
      body: "Aseprite'tan Godot'ya sprite sayfasını hangi ayarlarla aktarmalıyız?",
      status: "CLAIMED",
      claimedById: users.assistant,
      claimedAt: new Date(),
    },
  });

  // Yarışma başladığında açıklanmış tema. Bildirim zaten gönderilmiş sayılır.
  await prisma.jamTheme.create({
    data: {
      eventId: event.id,
      title: "Döngüler",
      description: "Tekrar eden bir şey oyununuzun merkezinde olsun: zaman, mevsim, hayat ya da bir hata.",
      revealAt: days(-1),
      notifiedAt: new Date(),
      updatedById: users.organizer,
    },
  });
  // Henüz açıklanmamış tema: organizatör dışında kimse göremez (kabul testi 11).
  const upcoming = await prisma.event.findUniqueOrThrow({ where: { slug: "kamp-2027-bahar" } });
  await prisma.jamTheme.upsert({
    where: { eventId: upcoming.id },
    update: {},
    create: { eventId: upcoming.id, title: "Sınırlar", description: "Gizli tema örneği.", revealAt: days(36), updatedById: users.organizer },
  });
}

// ── Oyun teslimleri (Game Jam 2026 Güz) ────────────────────────

const DEMO_GAME_HTML = `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><title>Gölge Döngüsü</title>
<style>html,body{margin:0;height:100%;background:#0f172a;color:#e2e8f0;font-family:sans-serif}canvas{display:block;margin:auto}</style>
</head>
<body><canvas id="oyun" width="640" height="360"></canvas><script src="game.js"></script></body>
</html>`;

// Küçük örnek oyun: ok tuşlarıyla kare hareket eder, geçmiş denemelerin gölgesi peşinden gelir.
const DEMO_GAME_JS = `const c = document.getElementById("oyun");
const g = c.getContext("2d");
const p = { x: 40, y: 300 }, keys = {}, trail = [];
addEventListener("keydown", (e) => (keys[e.key] = true));
addEventListener("keyup", (e) => (keys[e.key] = false));
function frame() {
  if (keys.ArrowLeft) p.x -= 3;
  if (keys.ArrowRight) p.x += 3;
  if (keys.ArrowUp) p.y -= 3;
  if (keys.ArrowDown) p.y += 3;
  p.x = (p.x + 640) % 640; p.y = Math.max(0, Math.min(340, p.y));
  trail.push({ ...p }); if (trail.length > 120) trail.shift();
  g.fillStyle = "#0f172a"; g.fillRect(0, 0, 640, 360);
  trail.forEach((t, i) => { g.fillStyle = "rgba(148,163,184," + i / 240 + ")"; g.fillRect(t.x, t.y, 20, 20); });
  g.fillStyle = "#f59e0b"; g.fillRect(p.x, p.y, 20, 20);
  g.fillStyle = "#e2e8f0"; g.fillText("Ok tuşlarıyla hareket et — gölgen seni takip ediyor", 12, 20);
  requestAnimationFrame(frame);
}
frame();`;

async function seedGames(users: Record<DemoKey, string>) {
  const event = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  if ((await prisma.game.count({ where: { eventId: event.id } })) > 0) return;
  const teams = await prisma.team.findMany({ where: { eventId: event.id }, include: { members: true }, orderBy: { createdAt: "asc" } });
  const demoTeam = teams.find((t) => t.members.some((m) => m.userId === users.participant));
  const others = teams.filter((t) => t.id !== demoTeam?.id);
  if (!demoTeam || others.length === 0) return;

  // Demo takım: taslak oyun, iki HTML5 sürümü (teslim süresi açık; yeni sürüm yüklenebilir).
  const game = await prisma.game.create({
    data: {
      eventId: event.id,
      teamId: demoTeam.id,
      slug: "golge-dongusu",
      title: "Gölge Döngüsü",
      description: "Her denemende bir önceki denemenin gölgesiyle birlikte oynadığın bir bulmaca-platform oyunu.",
      genre: "Bulmaca / platform",
      engine: "Saf JavaScript (canvas)",
      technologies: "HTML5, Canvas API",
      howToPlay: "Ok tuşlarıyla hareket et. Gölgen 2 saniye önceki konumunu izler.",
      githubUrl: demoTeam.githubUrl,
      credits: {
        create: demoTeam.members.map((m) => ({ userId: m.userId, role: m.userId === users.participant ? "Oynanış programlama" : m.category === "DESIGNER" ? "Görsel tasarım" : "Seviye tasarımı" })),
      },
    },
  });
  try {
    for (const [i, note] of ["İlk oynanabilir sürüm", "Gölge efekti eklendi"].entries()) {
      const js = i === 0 ? DEMO_GAME_JS.replace("trail.forEach", "[].forEach") : DEMO_GAME_JS;
      const zip = zipSync({ "index.html": strToU8(DEMO_GAME_HTML), "game.js": strToU8(js) });
      const extracted = await extractHtml5Game(zip);
      await prisma.gameVersion.create({
        data: { gameId: game.id, number: i + 1, kind: "HTML5", note, createdById: users.participant, ...extracted },
      });
    }
  } catch (err) {
    console.warn("Örnek HTML5 oyun yüklenemedi (depolama çalışıyor mu?):", (err as Error).message);
  }

  // İkinci takım: bağlantıyla teslim, kesinleşti ve yayında.
  const published = await prisma.game.create({
    data: {
      eventId: event.id,
      teamId: others[0].id,
      slug: "bug-avi",
      title: "Bug Avı",
      description: "Kodun içinde saklanan hataları zamana karşı yakaladığın hızlı bir arcade oyunu.",
      genre: "Arcade",
      engine: "Godot 4",
      technologies: "GDScript",
      howToPlay: "Fareyle hataların üzerine tıkla; her döngüde hız artar.",
    },
  });
  const link = await prisma.gameVersion.create({
    data: { gameId: published.id, number: 1, kind: "LINK", linkUrl: "https://example.com/bug-avi", note: "Masaüstü sürümü", createdById: others[0].members[0].userId },
  });
  await prisma.game.update({
    where: { id: published.id },
    data: { status: "PUBLISHED", finalVersionId: link.id, finalizedAt: new Date(), finalizedById: others[0].members[0].userId, publishedAt: new Date(), publishedById: users.organizer },
  });
  // Üçüncü takım henüz teslim etmedi (organizatör panelinde "teslim yok" görünür).
}

// ── Jüri, ödüller ve halk oyları (Game Jam 2026 Güz) ───────────

async function seedJury(users: Record<DemoKey, string>) {
  const event = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  if ((await prisma.juryCriterion.count({ where: { eventId: event.id } })) > 0) return;

  const criteria = [
    { name: "Eğlence", description: "Oynaması keyifli mi?", weight: 30 },
    { name: "Tema uyumu", description: "Jam temasını ne kadar iyi yorumluyor?", weight: 25 },
    { name: "Görsel ve ses", description: "Sanat yönetimi, ses ve müzik", weight: 20 },
    { name: "Teknik", description: "Kararlılık, kontroller, performans", weight: 15 },
    { name: "Özgünlük", description: "Fikir ne kadar yeni?", weight: 10 },
  ];
  const created: { id: string }[] = [];
  for (const [order, c] of criteria.entries()) {
    created.push(await prisma.juryCriterion.create({ data: { eventId: event.id, order, minScore: 1, maxScore: 10, ...c } }));
  }
  await prisma.eventSettings.update({ where: { eventId: event.id }, data: { tieBreakCriterionId: created[0].id } });

  const games = await prisma.game.findMany({ where: { eventId: event.id }, include: { team: { include: { members: true } } } });
  for (const g of games) {
    await prisma.juryAssignment.create({ data: { eventId: event.id, gameId: g.id, juryUserId: users.jury } });
  }

  // Kesinleşmiş oyun için onaylanmış değerlendirme. Önce puanlar (taslakken), sonra onay.
  const finalized = games.find((g) => g.status !== "DRAFT");
  if (finalized) {
    const evaluation = await prisma.juryEvaluation.create({
      data: { eventId: event.id, gameId: finalized.id, juryUserId: users.jury, comment: "Kontroller akıcı, tema yorumu yaratıcı. Ses efektleri eklenirse çok daha iyi olur." },
    });
    const scores = [8, 7, 6, 8, 9];
    await prisma.juryScore.createMany({ data: created.map((c, i) => ({ evaluationId: evaluation.id, criterionId: c.id, score: scores[i] })) });
    await prisma.juryEvaluation.update({ where: { id: evaluation.id }, data: { status: "SUBMITTED", submittedAt: new Date() } });

    // Halk oyları: takımı dışındaki iki katılımcı.
    const voters = await prisma.teamMember.findMany({ where: { eventId: event.id, teamId: { not: finalized.teamId } }, take: 2 });
    for (const v of voters) {
      await prisma.publicVote.create({ data: { eventId: event.id, gameId: finalized.id, userId: v.userId } });
    }
  }

  await prisma.awardCategory.createMany({
    data: [
      { eventId: event.id, name: "Jüri birincisi", kind: "JURY_RANK", rank: 1, order: 0 },
      { eventId: event.id, name: "Jüri ikincisi", kind: "JURY_RANK", rank: 2, order: 1 },
      { eventId: event.id, name: "Halkın favorisi", kind: "PUBLIC_VOTE", order: 2 },
      { eventId: event.id, name: "En iyi görsel tasarım", kind: "MANUAL", gameId: finalized?.id ?? null, order: 3 },
    ],
  });
}

// ── Duyurular, bildirimler, arşiv ve belgeler ──────────────────

async function seedNoticesArchiveCertificates(users: Record<DemoKey, string>) {
  const jam = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  if ((await prisma.announcement.count({ where: { eventId: jam.id } })) > 0) return;

  // Yayınlanmış duyuru ve bildirimleri; bir de ileri tarihe planlanmış duyuru.
  const members = await prisma.eventRoleAssignment.findMany({ where: { eventId: jam.id }, select: { userId: true } });
  await prisma.announcement.create({
    data: {
      eventId: jam.id,
      title: "Game Jam başladı!",
      body: "Tema açıklandı. Takım çalışma alanınızdan görev panosunu kullanmayı ve devlog yazmayı unutmayın.",
      audience: [],
      publishAt: days(-1),
      publishedAt: days(-1),
      recipientCount: new Set(members.map((m) => m.userId)).size,
      createdById: users.organizer,
    },
  });
  await prisma.notification.createMany({
    data: [...new Set(members.map((m) => m.userId))].map((userId) => ({
      userId,
      eventId: jam.id,
      title: "Game Jam başladı!",
      body: "Tema açıklandı. Takım çalışma alanınızdan görev panosunu kullanmayı ve devlog yazmayı unutmayın.",
      link: "/etkinlik/jam-2026-guz/jam",
      createdAt: days(-1),
    })),
  });
  await prisma.announcement.create({
    data: {
      eventId: jam.id,
      title: "Jüri sunumları",
      body: "Teslimden sonra her takım 3 dakikalık bir sunum yapacak.",
      audience: ["PARTICIPANT", "JURY"],
      sendEmail: true,
      publishAt: days(1),
      createdById: users.organizer,
    },
  });

  // Arşivlenmiş etkinlik (Game Jam 2025): tema, eğitim, takımlar, yayınlanmış oyun, ödül.
  const past = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2025" } });
  if ((await prisma.team.count({ where: { eventId: past.id } })) === 0) {
    const competition = await prisma.eventPhase.findUniqueOrThrow({ where: { eventId_type: { eventId: past.id, type: "COMPETITION" } } });
    await prisma.jamTheme.create({
      data: { eventId: past.id, title: "Tek tuş", description: "Oyun yalnızca tek bir tuşla oynanmalı.", revealAt: competition.startsAt, notifiedAt: competition.startsAt, updatedById: users.organizer },
    });
    await prisma.trainingSession.create({
      data: {
        eventId: past.id,
        title: "Unity ile hızlı prototipleme",
        startsAt: days(-365),
        endsAt: new Date(days(-365).getTime() + 3 * 60 * 60 * 1000),
        plannedMinutes: 180,
        staff: { create: [{ userId: users.instructor, role: "INSTRUCTOR" }] },
      },
    });
    const pastPeople = await prisma.user.findMany({ where: { email: { in: ["jam1@ogr.gamejam.local", "jam8@ogr.gamejam.local", "jam2@ogr.gamejam.local"] } }, select: { id: true } });
    for (const u of pastPeople) {
      await prisma.eventRoleAssignment.upsert({
        where: { eventId_userId_role: { eventId: past.id, userId: u.id, role: "PARTICIPANT" } },
        update: {},
        create: { eventId: past.id, userId: u.id, role: "PARTICIPANT" },
      });
    }
    const teamA = await prisma.team.create({
      data: {
        eventId: past.id,
        name: "Tek Tık Stüdyo",
        members: {
          create: [
            { eventId: past.id, userId: users.participant, category: "PROGRAMMER" },
            ...(pastPeople[0] ? [{ eventId: past.id, userId: pastPeople[0].id, category: "DESIGNER" as const }] : []),
          ],
        },
      },
    });
    if (pastPeople[1]) {
      await prisma.team.create({
        data: { eventId: past.id, name: "Yavaş Çekim", members: { create: [{ eventId: past.id, userId: pastPeople[1].id, category: "PROGRAMMER" }] } },
      });
    }
    const game = await prisma.game.create({
      data: {
        eventId: past.id,
        teamId: teamA.id,
        slug: "tek-tik-kahraman",
        title: "Tek Tık Kahraman",
        description: "Yalnızca boşluk tuşuyla oynanan, ritim tabanlı bir macera oyunu.",
        genre: "Ritim",
        engine: "Unity",
      },
    });
    const version = await prisma.gameVersion.create({
      data: { gameId: game.id, number: 1, kind: "LINK", linkUrl: "https://example.com/tek-tik-kahraman", note: "Jam sürümü", createdById: users.participant, createdAt: competition.endsAt },
    });
    await prisma.game.update({
      where: { id: game.id },
      data: { status: "PUBLISHED", finalVersionId: version.id, finalizedAt: competition.endsAt, publishedAt: competition.endsAt, publishedById: users.organizer },
    });
    await prisma.awardCategory.create({ data: { eventId: past.id, name: "Jüri özel ödülü", kind: "MANUAL", gameId: game.id } });

    // Belgeler: biri üretim kuyruğunda (npm run jobs:run ya da "Belgeler" sekmesi PDF'ini üretir),
    // biri iptal edilmiş (doğrulama sayfasında "geçersiz" görünür — kabul testi 22).
    await prisma.certificate.create({
      data: { number: "GJ-2025-DEMO-GCRL", key: `${past.id}:${users.participant}:PARTICIPANT:`, eventId: past.id, userId: users.participant, type: "PARTICIPANT" },
    });
    await prisma.certificate.create({
      data: { number: "GJ-2025-DEMO-AWRD", key: `${past.id}:${users.participant}:AWARD:Jüri özel ödülü`, eventId: past.id, userId: users.participant, type: "AWARD", detail: "Jüri özel ödülü" },
    });
    if (pastPeople[1]) {
      await prisma.certificate.create({
        data: {
          number: "GJ-2025-TEST-IPTL",
          key: `${past.id}:${pastPeople[1].id}:PARTICIPANT:`,
          eventId: past.id,
          userId: pastPeople[1].id,
          type: "PARTICIPANT",
          status: "REVOKED",
          revokedAt: days(-200),
          revokedById: users.organizer,
          revokeReason: "Devam koşulu yanlış hesaplanmıştı; belge yanlışlıkla düzenlendi.",
        },
      });
    }
  }
}

// ── Galeri (örnek fotoğraflar sharp ile üretilir) ──────────────

async function demoPhoto(title: string, color: string): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
    <rect width="100%" height="100%" fill="${color}"/>
    <circle cx="950" cy="200" r="140" fill="rgba(255,255,255,0.15)"/>
    <text x="60" y="700" font-family="sans-serif" font-size="72" font-weight="bold" fill="#fff">${title}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
}

async function seedGallery(users: Record<DemoKey, string>) {
  const jam = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  if ((await prisma.mediaPost.count({ where: { eventId: jam.id } })) > 0) return;
  // Depolama çalışmıyorsa fotoğraflar eklenemez ama albüm kalır; tekrar çalıştırmada yeniden oluşturulmaz.
  const album = await prisma.mediaAlbum.upsert({
    where: { eventId_name: { eventId: jam.id, name: "Jam 1. gün" } },
    update: {},
    create: { eventId: jam.id, name: "Jam 1. gün" },
  });

  const items = [
    { eventId: jam.id, title: "Açılış konuşması", color: "#0F766E", visibility: "PUBLIC" as const, author: users.organizer },
    { eventId: jam.id, title: "Takımlar iş başında", color: "#7C3AED", visibility: "PUBLIC" as const, author: users.participant },
    { eventId: jam.id, title: "Gece kodlaması", color: "#1E293B", visibility: "EVENT" as const, author: users.participant },
  ];
  const past = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2025" } });
  const created: { id: string }[] = [];
  try {
    for (const item of [...items, { eventId: past.id, title: "Ödül töreni 2025", color: "#1D4ED8", visibility: "PUBLIC" as const, author: users.organizer }]) {
      const bytes = await demoPhoto(item.title, item.color);
      const key = `image/demo/${createHash("sha256").update(item.title).digest("hex").slice(0, 16)}-${Date.now()}.jpg`;
      await putObject("PRIVATE", key, bytes, "image/jpeg");
      const file = await prisma.fileObject.create({
        data: { bucket: "PRIVATE", storageKey: key, originalName: "foto.jpg", mimeType: "image/jpeg", sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), uploadedById: item.author, eventId: item.eventId },
      });
      created.push(
        await prisma.mediaPost.create({
          data: { eventId: item.eventId, authorId: item.author, kind: "IMAGE", fileId: file.id, caption: item.title, visibility: item.visibility, albumId: item.eventId === jam.id ? album.id : null },
        }),
      );
    }
  } catch (err) {
    console.warn("Örnek galeri fotoğrafları eklenemedi (depolama ya da sharp):", (err as Error).message);
    return;
  }

  const [opening, teams] = created;
  await prisma.mediaLike.createMany({ data: [{ postId: opening.id, userId: users.participant }, { postId: teams.id, userId: users.organizer }] });
  await prisma.mediaComment.create({ data: { postId: teams.id, authorId: users.instructor, body: "Harika bir enerji var!" } });
  await prisma.mediaTag.create({ data: { postId: teams.id, userId: users.participant, createdById: users.participant } });
  // Moderasyon kuyruğunda bekleyen bir bildirim.
  await prisma.mediaReport.create({ data: { postId: teams.id, reporterId: users.assistant, reason: "Arka planda bir katılımcının ekranındaki kişisel bilgi okunuyor." } });
}

/**
 * Faz 7-C: sponsorluk tutarları, bütçe kalemleri, envanter ve tahsisler, ikram planı,
 * organizatör görevleri. Yıllar arası karşılaştırma için geçmiş etkinliğe de birkaç kalem eklenir.
 * Tekrar çalıştırıldığında kayıtları çoğaltmaz.
 */
async function seedBudget(users: Record<DemoKey, string>) {
  const jam = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  const past = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2025" } });
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  // Sponsorlar: ilki nakdi, ikincisi ayni katkı.
  const sponsors = await prisma.eventSponsor.findMany({ where: { eventId: jam.id }, orderBy: { order: "asc" } });
  if (sponsors[0] && sponsors[0].amount === null) {
    await prisma.eventSponsor.update({ where: { id: sponsors[0].id }, data: { contribution: "CASH", amount: 25000 } });
  }
  if (sponsors[1] && sponsors[1].amount === null) {
    await prisma.eventSponsor.update({
      where: { id: sponsors[1].id },
      data: { contribution: "IN_KIND", amount: 12000, inKindNote: "Jam boyunca 10 adet grafik tablet ödünç" },
    });
  }

  if ((await prisma.budgetItem.count({ where: { eventId: jam.id } })) === 0) {
    await prisma.budgetItem.createMany({
      data: [
        { eventId: jam.id, kind: "INCOME", category: "Fakülte desteği", description: "Mühendislik Fakültesi etkinlik desteği", amount: 15000, occurredOn: day("2026-09-01"), createdById: users.organizer },
        { eventId: jam.id, kind: "EXPENSE", category: "Ödül", description: "Birincilik, ikincilik ve üçüncülük ödülleri", amount: 18000, occurredOn: day("2026-11-20"), createdById: users.organizer },
        { eventId: jam.id, kind: "EXPENSE", category: "Basılı materyal", description: "Afiş, yaka kartı ve sertifika baskısı", amount: 2750.5, occurredOn: day("2026-10-02"), createdById: users.organizer },
        { eventId: jam.id, kind: "EXPENSE", category: "Tanıtım", description: "Sosyal medya tanıtımı", amount: 1500, occurredOn: day("2026-09-15"), createdById: users.organizer },
      ],
    });
  }
  if ((await prisma.budgetItem.count({ where: { eventId: past.id } })) === 0) {
    await prisma.budgetItem.createMany({
      data: [
        { eventId: past.id, kind: "EXPENSE", category: "Ödül", description: "2025 jam ödülleri", amount: 12000, occurredOn: day("2025-11-22"), createdById: users.organizer },
        { eventId: past.id, kind: "EXPENSE", category: "Basılı materyal", description: "Afiş ve sertifika baskısı", amount: 1900, occurredOn: day("2025-10-05"), createdById: users.organizer },
      ],
    });
  }

  if ((await prisma.equipmentItem.count({ where: { eventId: jam.id } })) === 0) {
    const tablets = await prisma.equipmentItem.create({
      data: { eventId: jam.id, name: "Grafik tablet", category: "Donanım", quantity: 10, note: "Sponsordan ödünç" },
    });
    const headsets = await prisma.equipmentItem.create({
      data: { eventId: jam.id, name: "Kulaklık", category: "Donanım", quantity: 12, unitCost: 450 },
    });
    await prisma.equipmentItem.create({
      data: { eventId: jam.id, name: "Uzatma kablosu", category: "Altyapı", quantity: 15, unitCost: 120 },
    });
    const teams = await prisma.team.findMany({ where: { eventId: jam.id }, orderBy: { name: "asc" }, take: 2 });
    if (teams[0]) {
      await prisma.equipmentAssignment.create({ data: { itemId: tablets.id, teamId: teams[0].id, quantity: 2, assignedById: users.organizer } });
      await prisma.equipmentAssignment.create({ data: { itemId: headsets.id, teamId: teams[0].id, quantity: 4, assignedById: users.organizer } });
    }
    if (teams[1]) {
      await prisma.equipmentAssignment.create({
        data: { itemId: tablets.id, teamId: teams[1].id, quantity: 1, assignedById: users.organizer, returnedAt: new Date(), note: "Sorunsuz iade" },
      });
    }
  }

  if ((await prisma.cateringMeal.count({ where: { eventId: jam.id } })) === 0) {
    await prisma.cateringMeal.createMany({
      data: [
        { eventId: jam.id, day: day("2026-11-14"), meal: "LUNCH", headcount: 40, unitCost: 140, supplier: "Kampüs yemekhanesi" },
        { eventId: jam.id, day: day("2026-11-14"), meal: "DINNER", headcount: 40, unitCost: 160, supplier: "Kampüs yemekhanesi", note: "4 vejetaryen" },
        { eventId: jam.id, day: day("2026-11-15"), meal: "BREAKFAST", headcount: 36, unitCost: 85 },
        { eventId: jam.id, day: day("2026-11-15"), meal: "SNACK", headcount: 40, unitCost: 35.5, note: "Gece ikramı: pizza ve içecek" },
      ],
    });
  }
  if ((await prisma.cateringMeal.count({ where: { eventId: past.id } })) === 0) {
    await prisma.cateringMeal.create({ data: { eventId: past.id, day: day("2025-11-15"), meal: "LUNCH", headcount: 30, unitCost: 110 } });
  }

  if ((await prisma.organizerTask.count({ where: { eventId: jam.id } })) === 0) {
    const now = Date.now();
    await prisma.organizerTask.createMany({
      data: [
        { eventId: jam.id, title: "Salon rezervasyonunu onayla", status: "DONE", completedAt: new Date(now - 10 * 864e5), assigneeId: users.organizer, createdById: users.organizer },
        { eventId: jam.id, title: "Jüri yemeğini ayarla", status: "IN_PROGRESS", dueAt: day(new Date(now + 3 * 864e5).toISOString().slice(0, 10)), assigneeId: users.organizer, createdById: users.organizer },
        { eventId: jam.id, title: "Sertifika baskısı için teklif al", status: "TODO", dueAt: day(new Date(now - 2 * 864e5).toISOString().slice(0, 10)), createdById: users.organizer, description: "En az üç matbaadan teklif." },
        { eventId: jam.id, title: "Ödül töreni sunucusunu belirle", status: "TODO", createdById: users.organizer },
      ],
    });
  }
}

/** Çalışma alanları: iki laboratuvar; takımlar dengeli dağıtılır, sonuncusu atanmamış bırakılır (demo için). */
async function seedWorkspaces() {
  const jam = await prisma.event.findUniqueOrThrow({ where: { slug: "jam-2026-guz" } });
  const labs = [
    { name: "Bilgisayar Lab 1", location: "Mühendislik Fakültesi B blok, zemin kat", capacity: 8, notes: "Projeksiyon ve uzatma kabloları var." },
    { name: "Bilgisayar Lab 2", location: "Mühendislik Fakültesi B blok, 1. kat", capacity: 6, notes: "" },
  ];
  const ids: string[] = [];
  for (const lab of labs) {
    const ws = await prisma.workspace.upsert({
      where: { eventId_name: { eventId: jam.id, name: lab.name } },
      update: {},
      create: { eventId: jam.id, ...lab },
    });
    ids.push(ws.id);
  }
  const teams = await prisma.team.findMany({ where: { eventId: jam.id }, orderBy: { name: "asc" }, select: { id: true } });
  for (const [i, t] of teams.slice(0, -1).entries()) {
    await prisma.team.update({ where: { id: t.id }, data: { workspaceId: ids[i % ids.length] } });
  }
}

async function main() {
  // Yerel olmayan veritabanına bilinen şifreyle hiçbir şey yazılmaz (prisma/seed-guard.ts).
  const blocker = seedBlocker(process.env);
  if (blocker) {
    console.error(`Örnek veri yazılmadı: ${blocker}`);
    process.exitCode = 1;
    return;
  }
  await seedFaculties();
  const users = await seedUsers();
  await seedEvents(users);
  await seedApplications(users);
  await seedTrainings(users);
  await seedPayoutsAndCreative(users);
  await seedTeamsAndJam(users);
  await seedGames(users);
  await seedJury(users);
  await seedNoticesArchiveCertificates(users);
  await seedGallery(users);
  await seedBudget(users);
  await seedWorkspaces();

  console.log("Seed tamam:", {
    faculties: await prisma.faculty.count(),
    departments: await prisma.department.count(),
    users: await prisma.user.count(),
    events: await prisma.event.count(),
    roles: await prisma.eventRoleAssignment.count(),
    applications: await prisma.application.count(),
    trainings: await prisma.trainingSession.count(),
    payouts: await prisma.payout.count(),
    teams: await prisma.team.count(),
    games: await prisma.game.count(),
    evaluations: await prisma.juryEvaluation.count(),
    certificates: await prisma.certificate.count(),
    photos: await prisma.mediaPost.count(),
    budgetItems: await prisma.budgetItem.count(),
    equipment: await prisma.equipmentItem.count(),
    meals: await prisma.cateringMeal.count(),
    tasks: await prisma.organizerTask.count(),
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
