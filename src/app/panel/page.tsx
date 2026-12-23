import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { listMyApplications } from "@/modules/applications/service";
import { ATTENDANCE_RISK_LABELS } from "@/modules/trainings/rules";
import { myAttendance } from "@/modules/trainings/service";
import { logoutAction, resendVerificationAction } from "./actions";

export const metadata: Metadata = { title: "Panel" };

const ROLE_LABELS: Record<string, string> = {
  ORGANIZER: "Organizatör",
  INSTRUCTOR: "Eğitmen",
  ASSISTANT_INSTRUCTOR: "Yardımcı eğitmen",
  JURY: "Jüri",
  PARTICIPANT: "Katılımcı",
  APPLICANT: "Başvuru sahibi",
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Taslak",
  PUBLISHED: "Yayında",
  ARCHIVED: "Arşiv",
};

export default function PanelPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-12">
      <Suspense fallback={<p className="text-zinc-500">Yükleniyor…</p>}>
        <PanelContent />
      </Suspense>
    </main>
  );
}

async function PanelContent() {
  const user = await requireUser();
  const roles = await prisma.eventRoleAssignment.findMany({
    where: { userId: user.id },
    include: { event: { select: { name: true, status: true, year: true, slug: true } } },
    orderBy: [{ event: { year: "desc" } }, { role: "asc" }],
  });
  const [account, applications, attendance] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { emailVerifiedAt: true } }),
    listMyApplications(user.id),
    myAttendance(user.id),
  ]);

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Merhaba, {user.name}</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{user.email}</p>
          {user.isSystemAdmin && (
            <p className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
              Sistem yöneticisi
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/panel/profil"
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Profilim
          </Link>
          <Link
            href="/sifre-degistir"
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Şifre değiştir
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Çıkış yap
            </button>
          </form>
        </div>
      </header>


      {!account.emailVerifiedAt && (
        <div className="flex flex-col gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>E-posta adresiniz henüz doğrulanmadı. Etkinliklere başvurmak için e-postanızdaki bağlantıyı açın.</p>
          <ActionForm action={resendVerificationAction}>
            <SubmitButton variant="secondary" pendingText="Gönderiliyor…">
              Doğrulama bağlantısını yeniden gönder
            </SubmitButton>
          </ActionForm>
        </div>
      )}

      {attendance.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="devam-baslik">
          <h2 id="devam-baslik" className="text-lg font-medium">
            Devam durumum
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {attendance.map((a) => {
              const warn = a.risk.level === "below" || a.risk.level === "lost";
              const pct = Math.round(a.summary.rate * 100);
              const limit = Math.round(a.threshold * 100);
              return (
                <li
                  key={a.event.slug}
                  className={`flex flex-col gap-2 rounded-xl border p-4 ${
                    warn
                      ? "border-red-300 bg-red-50 dark:border-red-400/40 dark:bg-red-500/10"
                      : a.risk.level === "near"
                        ? "border-amber-300 bg-amber-50 dark:border-amber-400/40 dark:bg-amber-500/10"
                        : "border-zinc-200 bg-white/70 dark:border-white/10 dark:bg-white/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/etkinlik/${a.event.slug}/program`} className="font-medium hover:underline">
                      {a.event.name}
                    </Link>
                    <span className="text-xs font-semibold">{ATTENDANCE_RISK_LABELS[a.risk.level]}</span>
                  </div>
                  {/* İlerleme çubuğu: dolu kısım devam oranı, dikey çizgi eşik. */}
                  <div
                    className="relative h-2.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10"
                    role="img"
                    aria-label={`Devam oranı yüzde ${pct}, eşik yüzde ${limit}`}
                  >
                    <div
                      className={`h-full rounded-full ${warn ? "bg-red-500" : a.risk.level === "near" ? "bg-amber-500" : "bg-lime-500"}`}
                      style={{ width: `${pct}%` }}
                    />
                    <span aria-hidden className="absolute inset-y-0 w-0.5 bg-zinc-900 dark:bg-white" style={{ left: `${limit}%` }} />
                  </div>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300">{a.message}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Katıldığı {a.summary.attended} / biten {a.summary.held} oturum · mazeretli {a.summary.excused} · kalan {a.risk.upcoming}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {applications.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Başvurularım</h2>
          <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {applications.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <Link href={`/etkinlik/${a.event.slug}/basvuru`} className="font-medium hover:underline">
                  {a.event.name}
                </Link>
                <span className="text-sm">{APPLICATION_STATUS_LABELS[a.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(user.isSystemAdmin || roles.some((r) => r.role === "ORGANIZER")) && (
        <Link
          href="/yonetim/etkinlikler"
          className="self-start rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Etkinlik yönetimi →
        </Link>
      )}
      {user.isSystemAdmin && (
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <Link href="/yonetim/kullanicilar" className="text-sm font-medium hover:underline">
            Kullanıcılar ve hesap durumu →
          </Link>
          <Link href="/yonetim/fakulteler" className="text-sm font-medium hover:underline">
            Fakülte ve bölüm listesi →
          </Link>
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Etkinliklerdeki rolleriniz</h2>
        {roles.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Henüz bir etkinlikte rolünüz yok.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {roles.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <Link href={`/etkinlik/${r.event.slug}`} className="font-medium hover:underline">
                    {r.event.name}
                  </Link>
                  <p className="text-xs text-zinc-500">{STATUS_LABELS[r.event.status] ?? r.event.status}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {["PARTICIPANT", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR"].includes(r.role) && (
                    <Link href={`/etkinlik/${r.event.slug}/program`} className="text-sm underline">
                      Eğitim programı
                    </Link>
                  )}
                  {["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"].includes(r.role) && (
                    <Link href={`/etkinlik/${r.event.slug}/hakedis`} className="text-sm underline">
                      Hakedişlerim
                    </Link>
                  )}
                  {r.role === "PARTICIPANT" && (
                    <Link href={`/etkinlik/${r.event.slug}/yaratici`} className="text-sm underline">
                      Yaratıcı girdiler
                    </Link>
                  )}
                  {r.role === "PARTICIPANT" && (
                    <Link href={`/etkinlik/${r.event.slug}/takim`} className="text-sm underline">
                      Takımım
                    </Link>
                  )}
                  {["PARTICIPANT", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR"].includes(r.role) && (
                    <Link href={`/etkinlik/${r.event.slug}/jam`} className="text-sm underline">
                      Game Jam
                    </Link>
                  )}
                  {["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"].includes(r.role) && (
                    <Link href={`/etkinlik/${r.event.slug}/destek`} className="text-sm underline">
                      Destek talepleri
                    </Link>
                  )}
                  {r.role === "JURY" && (
                    <Link href={`/etkinlik/${r.event.slug}/juri`} className="text-sm underline">
                      Jüri değerlendirmesi
                    </Link>
                  )}
                  {r.role !== "APPLICANT" && (
                    <Link href={`/etkinlik/${r.event.slug}/sonuclar`} className="text-sm underline">
                      Sonuçlar
                    </Link>
                  )}
                  {r.role !== "APPLICANT" && (
                    <Link href={`/etkinlik/${r.event.slug}/galeri`} className="text-sm underline">
                      Galeri
                    </Link>
                  )}
                  <span className="rounded bg-zinc-100 px-2 py-0.5 text-sm dark:bg-zinc-800">
                    {ROLE_LABELS[r.role] ?? r.role}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
