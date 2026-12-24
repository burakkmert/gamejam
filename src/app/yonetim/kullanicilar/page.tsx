import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { canSystem } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/datetime";
import { listUsers } from "@/modules/accounts/profile";
import { listPendingRoleRequests } from "@/modules/accounts/role-requests";
import { ASSIGNABLE_ROLES } from "@/modules/events/event.schema";
import { ROLE_LABELS } from "@/modules/events/labels";
import { parseUserListQuery, USER_STATUS_FILTERS, userListHref, type UserListQuery } from "@/modules/accounts/profile-rules";
import { AdminHead, Loading, NoAccess, Rozet, Section } from "../etkinlikler/ui";
import { RoleRequestList } from "../role-request-list";
import { decideRoleRequestAction, inviteUserAction, resendInviteAction, setUserActiveAction } from "./actions";

export const metadata: Metadata = { title: "Kullanıcılar" };

export default function UsersPage({ searchParams }: PageProps<"/yonetim/kullanicilar">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <AdminHead back={{ href: "/panel", label: "Panel" }} title="Kullanıcılar" />
      <Suspense fallback={<Loading />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/yonetim/kullanicilar">["searchParams"] }) {
  const user = await requireUser();
  if (!canSystem({ userId: user.id, isSystemAdmin: user.isSystemAdmin }, "system.users.manage")) return <NoAccess />;
  const query = parseUserListQuery(await searchParams);
  const actor = { userId: user.id, isSystemAdmin: user.isSystemAdmin };
  const [{ rows, total, page, pages }, events, requests] = await Promise.all([
    listUsers(query),
    prisma.event.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: [{ year: "desc" }, { name: "asc" }], select: { id: true, name: true } }),
    listPendingRoleRequests(actor),
  ]);

  return (
    <>
      <p className="-mt-4 text-sm text-zinc-600 dark:text-zinc-400">
        Pasifleştirilen hesap giriş yapamaz ve açık oturumları kapanır. Başvuru, oyun ve sertifika gibi verileri silinmez;
        hesap istendiğinde yeniden etkinleştirilebilir.
      </p>
      <Section
        id="istekler"
        vurgu={requests.length > 0 ? "turuncu" : undefined}
        title={
          <>
            Bekleyen rol istekleri
            <Rozet ton={requests.length > 0 ? "turuncu" : "gri"} nokta={requests.length > 0}>
              {requests.length}
            </Rozet>
          </>
        }
        description="Eğitmen, jüri ve ekip üyeleri /kayit sayfasından kendisi kaydolur ve bir rol ister. İstek onaylanana kadar hesap hiçbir etkinlik yetkisi almaz. E-postası doğrulanmamış istek onaylanamaz."
      >
        <RoleRequestList requests={requests} showEvent decideAction={(id, d) => decideRoleRequestAction.bind(null, id, d)} canDecide={() => true} />
      </Section>
      <Section
        id="davet"
        vurgu="mor"
        title="Kişi davet et"
        description="Eğitmen, yardımcı eğitmen, jüri ve organizatörlerin hesabı davetle açılır (öğrenciler /kayit ile kendisi kaydolur). Kişiye 72 saat geçerli, tek kullanımlık bir bağlantı gider; şifresini o bağlantıda belirleyene kadar giriş yapamaz. Bağlantı ve şifre bu sayfada gösterilmez."
      >
        <ActionForm action={inviteUserAction} resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="name" label="Ad soyad" autoComplete="off" />
            <Field name="email" label="E-posta" type="email" autoComplete="off" />
            <Select
              name="eventId"
              label="Etkinlik (isteğe bağlı)"
              options={[{ value: "", label: "Etkinlik yok" }, ...events.map((e) => ({ value: e.id, label: e.name }))]}
            />
            <Select
              name="role"
              label="Rol (isteğe bağlı)"
              options={[{ value: "", label: "Rol yok" }, ...ASSIGNABLE_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))]}
            />
          </div>
          <SubmitButton pendingText="Gönderiliyor…">Davet gönder</SubmitButton>
        </ActionForm>
      </Section>

      <form method="get" role="search" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-56 flex-1 flex-col gap-1">
          <label htmlFor="q" className="text-sm font-medium">
            Ara
          </label>
          <input
            id="q"
            name="q"
            defaultValue={query.q}
            placeholder="Ad, e-posta ya da öğrenci numarası"
            className="gj-girdi"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="durum" className="text-sm font-medium">
            Durum
          </label>
          <select
            id="durum"
            name="durum"
            defaultValue={query.status}
            className="gj-girdi"
          >
            {Object.entries(USER_STATUS_FILTERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="gj-dugme text-sm">
          Listele
        </button>
      </form>

      <p className="text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">
        {total} kullanıcı{pages > 1 ? ` · Sayfa ${page} / ${pages}` : ""}
      </p>

      {rows.length === 0 ? (
        <p className="border-[var(--oda-kenar)] rounded-2xl border-2 border-dashed px-4 py-6 text-center text-sm text-zinc-500">
          Aramaya uyan kullanıcı yok.
        </p>
      ) : (
        <ul className="gj-kart divide-y divide-[var(--oda-kenar)] overflow-hidden">
          {rows.map((u) => (
            <li key={u.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${u.isActive ? "" : "opacity-70"} ${u.invitePending ? "border-l-8 border-l-amber-400" : ""}`}>
              <div className="flex min-w-0 flex-col">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {u.name}
                  {u.isSystemAdmin && <Rozet ton="mor">Yönetici</Rozet>}
                  {!u.isActive && <Rozet ton="kirmizi">Pasif</Rozet>}
                  {u.invitePending ? (
                    <Rozet ton="turuncu" nokta>
                      Davet bekliyor
                    </Rozet>
                  ) : (
                    !u.emailVerifiedAt && <Rozet ton="gri">E-posta doğrulanmadı</Rozet>
                  )}
                  {u.schoolEmail && <Rozet ton="turuncu">Kişisel e-posta · okul adresi doğrulanmadı</Rozet>}
                </span>
                <span className="break-all text-sm text-zinc-600 dark:text-zinc-400">
                  {u.email}
                  {u.studentNumber ? ` · ${u.studentNumber}` : ""}
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Kayıt {formatDate(u.createdAt)} · {u._count.roleAssignments} etkinlik rolü
                </span>
              </div>
              <div className="flex flex-wrap items-start justify-end gap-2">
                {u.invitePending && (
                  <ActionForm action={resendInviteAction.bind(null, u.id)} className="flex flex-col items-end gap-1">
                    <SubmitButton variant="secondary" pendingText="Gönderiliyor…">
                      Daveti yeniden gönder
                    </SubmitButton>
                  </ActionForm>
                )}
                {u.id !== user.id && (
                  <ActionForm action={setUserActiveAction.bind(null, u.id, !u.isActive)} className="flex flex-col items-end gap-1">
                    {u.isActive ? (
                      <SubmitButton variant="danger" pendingText="…" confirm={`${u.name} hesabı pasifleştirilir: giriş yapamaz ve açık oturumları kapanır. Verileri silinmez.`}>
                        Pasifleştir
                      </SubmitButton>
                    ) : (
                      <SubmitButton variant="secondary" pendingText="…">
                        Yeniden etkinleştir
                      </SubmitButton>
                    )}
                  </ActionForm>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && <Pagination query={query} page={page} pages={pages} />}
    </>
  );
}

function Pagination({ query, page, pages }: { query: UserListQuery; page: number; pages: number }) {
  const link = "gj-dugme-cizgi text-sm";
  return (
    <nav aria-label="Sayfalar" className="flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={userListHref(query, page - 1)} className={link} rel="prev">
          ← Önceki
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-zinc-600 dark:text-zinc-400">
        Sayfa {page} / {pages}
      </span>
      {page < pages ? (
        <Link href={userListHref(query, page + 1)} className={link} rel="next">
          Sonraki →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
