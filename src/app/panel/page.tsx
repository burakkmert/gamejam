import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { ActionForm, SubmitButton } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { listMyApplications } from "@/modules/applications/service";
import { ATTENDANCE_RISK_LABELS } from "@/modules/trainings/rules";
import { myAttendance } from "@/modules/trainings/service";
import { logoutAction, resendVerificationAction } from "./actions";

export const metadata: Metadata = { title: "Oyuncu Paneli" };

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
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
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
      <RoomPageHead zone="desks" title={`Merhaba, ${user.name}`} lead={user.email}>
        {user.isSystemAdmin && (
          <p className="w-fit rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-900">Sistem yöneticisi</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/panel/profil" className="gj-dugme-cizgi text-sm">
            Profilim
          </Link>
          <Link href="/sifre-degistir" className="gj-dugme-cizgi text-sm">
            Şifre değiştir
          </Link>
          <form action={logoutAction}>
            <button type="submit" className="gj-dugme-cizgi text-sm">
              Çıkış yap
            </button>
          </form>
        </div>
      </RoomPageHead>


      {!account.emailVerifiedAt && (
        <div className="flex flex-col gap-2 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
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
          <h2 id="devam-baslik" className="text-xl font-extrabold">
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
                  className={`flex flex-col gap-2 rounded-[20px] border-2 p-4 ${
                    warn
                      ? "border-red-300 bg-red-50 dark:border-red-400/40 dark:bg-red-500/10"
                      : a.risk.level === "near"
                        ? "border-amber-300 bg-amber-50 dark:border-amber-400/40 dark:bg-amber-500/10"
                        : "border-[var(--oda-kenar)] bg-[var(--oda-sayfa-kart)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/etkinlik/${a.event.slug}/program`} className="font-bold hover:underline">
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
          <h2 className="text-xl font-extrabold">Başvurularım</h2>
          <ul className="gj-kart divide-y-2 divide-[var(--oda-kenar)] overflow-hidden">
            {applications.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <Link href={`/etkinlik/${a.event.slug}/basvuru`} className="font-bold hover:underline">
                  {a.event.name}
                </Link>
                <span className="gj-cip text-sm">{APPLICATION_STATUS_LABELS[a.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(user.isSystemAdmin || roles.some((r) => r.role === "ORGANIZER")) && (
        <Link
          href="/yonetim/etkinlikler"
          className="gj-dugme self-start text-sm"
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
        <h2 className="text-xl font-extrabold">Etkinliklerdeki rolleriniz</h2>
        {roles.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Henüz bir etkinlikte rolünüz yok.</p>
        ) : (
          <ul className="gj-kart divide-y-2 divide-[var(--oda-kenar)] overflow-hidden">
            {roles.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
                <div>
                  <Link href={`/etkinlik/${r.event.slug}`} className="font-bold hover:underline">
                    {r.event.name}
                  </Link>
                  <p className="text-xs text-zinc-500">{STATUS_LABELS[r.event.status] ?? r.event.status}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {["PARTICIPANT", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR"].includes(r.role) && (
                    <Link href={`/etkinlik/${r.event.slug}/program`} className="text-sm underline">
                      Görev Haritası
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
                      Kupa Odası
                    </Link>
                  )}
                  {r.role !== "APPLICANT" && (
                    <Link href={`/etkinlik/${r.event.slug}/galeri`} className="text-sm underline">
                      Anı Duvarı
                    </Link>
                  )}
                  <span className="gj-cip text-sm">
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
