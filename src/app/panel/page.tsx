import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { ActionForm, SubmitButton } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { ROLE_REQUEST_STATUS_LABELS } from "@/modules/accounts/role-request-rules";
import { panelStudentNotice } from "@/modules/accounts/personal-email-rules";
import { myRoleRequests } from "@/modules/accounts/role-requests";
import { roleViewFor } from "@/modules/accounts/role-view";
import type { ViewSection } from "@/modules/accounts/role-view-rules";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { listMyApplications } from "@/modules/applications/service";
import { ATTENDANCE_RISK_LABELS } from "@/modules/trainings/rules";
import { myAttendance } from "@/modules/trainings/service";
import { logoutAction, resendVerificationAction } from "./actions";

// Sekme başlığı role göre değişmez ("Oyuncu Paneli" yalnızca öğrencide görünür); sayfadaki ad rolden gelir.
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
  const [account, applications, attendance, view, requests] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { emailVerifiedAt: true, schoolEmail: true } }),
    listMyApplications(user.id),
    myAttendance(user.id),
    roleViewFor(user.id, user.isSystemAdmin),
    myRoleRequests(user.id),
  ]);
  const show = (s: ViewSection) => view.sections.includes(s);
  const studentNotice = panelStudentNotice(account, applications);
  const eventsWith = (...wanted: string[]) => {
    const seen = new Map<string, (typeof roles)[number]["event"]>();
    for (const r of roles) if (wanted.includes(r.role) && !seen.has(r.event.slug)) seen.set(r.event.slug, r.event);
    return [...seen.values()];
  };
  const [pendingRequestCount, juryCounts, teams] = await Promise.all([
    show("admin") ? prisma.roleRequest.count({ where: { status: "PENDING" } }) : Promise.resolve(0),
    show("jury")
      ? prisma.juryAssignment.groupBy({ by: ["eventId"], where: { juryUserId: user.id }, _count: { _all: true } })
      : Promise.resolve([]),
    show("participant")
      ? prisma.teamMember.findMany({ where: { userId: user.id }, select: { teamId: true, event: { select: { slug: true } } } })
      : Promise.resolve([]),
  ]);
  const teamBySlug = new Map(teams.map((t) => [t.event.slug, t.teamId]));
  const juryCountBySlug = new Map(
    roles.filter((r) => r.role === "JURY").map((r) => [r.event.slug, juryCounts.find((c) => c.eventId === r.eventId)?._count._all ?? 0]),
  );

  return (
    <>
      <RoomPageHead zone="desks" name={view.panelTitle ?? undefined} title={`Merhaba, ${user.name}`} lead={user.email}>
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


      {view.sections.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2" data-testid="rol-kartlari">
          {show("admin") && (
            <RoleCard id="kart-yonetici" title="Sistem yönetimi">
              <CardLink href="/yonetim/etkinlikler">Etkinlik yönetimi</CardLink>
              <CardLink href="/yonetim/kullanicilar">Kullanıcılar</CardLink>
              <CardLink href="/yonetim/kullanicilar#istekler">Bekleyen istekler ({pendingRequestCount})</CardLink>
              <CardLink href="/yonetim/fakulteler">Fakülteler</CardLink>
              {user.isSystemAdmin && <CardLink href="/yonetim/eposta">E-posta durumu</CardLink>}
            </RoleCard>
          )}
          {show("organizer") && (
            <RoleCard id="kart-organizator" title="Etkinliklerim">
              {eventsWith("ORGANIZER").map((e) => (
                <CardLink key={e.slug} href={`/yonetim/etkinlikler/${e.slug}`}>
                  {e.name} <span className="font-normal text-zinc-500">· {STATUS_LABELS[e.status] ?? e.status}</span>
                </CardLink>
              ))}
            </RoleCard>
          )}
          {show("instructor") && (
            <RoleCard id="kart-egitmen" title="Eğitmenlik">
              {eventsWith("INSTRUCTOR", "ASSISTANT_INSTRUCTOR").map((e) => (
                <div key={e.slug} className="flex flex-col gap-1">
                  <p className="text-xs font-bold text-zinc-500">{e.name}</p>
                  <CardLink href={`/etkinlik/${e.slug}/program`}>Eğitimlerim</CardLink>
                  <CardLink href={`/etkinlik/${e.slug}/destek`}>Destek talepleri</CardLink>
                  <CardLink href={`/etkinlik/${e.slug}/hakedis`}>Hakedişlerim</CardLink>
                </div>
              ))}
            </RoleCard>
          )}
          {show("jury") && (
            <RoleCard id="kart-juri" title="Jüri">
              {eventsWith("JURY").map((e) => (
                <CardLink key={e.slug} href={`/etkinlik/${e.slug}/juri`}>
                  Değerlendirilecek oyunlar ({juryCountBySlug.get(e.slug) ?? 0}) <span className="font-normal text-zinc-500">· {e.name}</span>
                </CardLink>
              ))}
            </RoleCard>
          )}
          {show("participant") && (
            <RoleCard id="kart-katilimci" title="Takımım ve görevlerim">
              {eventsWith("PARTICIPANT").map((e) => (
                <div key={e.slug} className="flex flex-col gap-1">
                  <p className="text-xs font-bold text-zinc-500">{e.name}</p>
                  <CardLink href={`/etkinlik/${e.slug}/takim`}>Takımım</CardLink>
                  <CardLink href={`/etkinlik/${e.slug}/program`}>Program</CardLink>
                  <CardLink href={attendance.length > 0 ? "#devam-baslik" : `/etkinlik/${e.slug}/program`}>Devam durumum</CardLink>
                  {teamBySlug.has(e.slug) ? (
                    <CardLink href={`/etkinlik/${e.slug}/takim/${teamBySlug.get(e.slug)}/oyun`}>Oyun teslimi</CardLink>
                  ) : (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">Oyun teslimi takımlar kurulunca açılır.</p>
                  )}
                </div>
              ))}
            </RoleCard>
          )}
          {show("applicant") && (
            <RoleCard id="kart-basvuru" title="Başvurumun durumu">
              {applications.length === 0 ? (
                <p className="text-sm">Henüz başvuru yok.</p>
              ) : (
                applications.map((a) => (
                  <CardLink key={a.id} href={`/etkinlik/${a.event.slug}/basvuru`}>
                    {a.event.name}: {APPLICATION_STATUS_LABELS[a.status]}
                  </CardLink>
                ))
              )}
            </RoleCard>
          )}
          {show("pending") && (
            <RoleCard id="kart-istek" title="Rol isteğim">
              <ul className="flex flex-col gap-1 text-sm">
                {requests
                  .filter((r) => r.status !== "APPROVED")
                  .map((r) => (
                    <li key={r.id}>
                      <span className="font-bold">{ROLE_LABELS[r.role] ?? r.role}</span> · {r.event.name}:{" "}
                      <span className="gj-cip">{ROLE_REQUEST_STATUS_LABELS[r.status]}</span>
                    </li>
                  ))}
              </ul>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                {account.emailVerifiedAt
                  ? "Organizasyon ekibi isteğinizi onaylayınca rolünüzün bölümleri burada açılır."
                  : "İsteğinizin onaylanabilmesi için önce e-posta adresinizi doğrulayın."}
              </p>
            </RoleCard>
          )}
        </div>
      )}

      {studentNotice && studentNotice.verifiedEvents.length > 0 && (
        <p role="status" className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-400/50 dark:bg-emerald-950/50 dark:text-emerald-200">
          Öğrenciliğiniz şu etkinlik{studentNotice.verifiedEvents.length > 1 ? "ler" : ""} için onaylandı:{" "}
          <strong>{studentNotice.verifiedEvents.join(", ")}</strong>.
        </p>
      )}

      {studentNotice?.warnUnverified &&
        (studentNotice.verifiedEvents.length === 0 ? (
          <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Kişisel e-postayla devam ediyorsunuz; okul adresiniz ({account.schoolEmail}) ve öğrenciliğiniz doğrulanmadı. Etkinliklere
            transkriptle başvurabilirsiniz; öğrenciliğinizi organizasyon ekibi transkripti inceleyerek doğrular.
          </p>
        ) : (
          <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Okul adresiniz ({account.schoolEmail}) doğrulanmadı. Diğer başvurularınızda öğrenciliğiniz henüz onaylanmadı;
            organizasyon ekibi transkripti inceleyerek doğrular.
          </p>
        ))}

      {!account.emailVerifiedAt && (
        <div className="flex flex-col gap-2 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            E-posta adresiniz henüz doğrulanmadı.{" "}
            {view.isStudent
              ? "Etkinliklere başvurmak için e-postanızdaki bağlantıyı açın."
              : "Rol isteğinizin onaylanabilmesi için e-postanızdaki bağlantıyı açın."}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <ActionForm action={resendVerificationAction}>
              <SubmitButton variant="secondary" pendingText="Gönderiliyor…">
                Doğrulama bağlantısını yeniden gönder
              </SubmitButton>
            </ActionForm>
            <Link href="/eposta-bekleniyor" className="font-bold underline underline-offset-4">
              Doğrulama mailine ulaşamadım
            </Link>
          </div>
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

      {view.isStudent && applications.length > 0 && (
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

/** Rolün işi: panelin en üstünde belirgin kart. */
function RoleCard({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="gj-kart flex flex-col gap-2 border-[var(--oda-mor)] p-4">
      <h2 id={id} className="text-lg font-extrabold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-sm font-bold underline-offset-4 hover:underline">
      {children} →
    </Link>
  );
}
