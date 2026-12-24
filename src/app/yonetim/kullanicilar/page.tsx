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
import { Loading, NoAccess } from "../etkinlikler/ui";
import { RoleRequestList } from "../role-request-list";
import { decideRoleRequestAction, inviteUserAction, resendInviteAction, setUserActiveAction } from "./actions";

export const metadata: Metadata = { title: "Kullanıcılar" };

export default function UsersPage({ searchParams }: PageProps<"/yonetim/kullanicilar">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Link href="/panel" className="text-sm text-zinc-500 hover:underline">
        ← Panel
      </Link>
      <h1 className="text-2xl font-semibold">Kullanıcılar</h1>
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
      <section id="istekler" aria-labelledby="istek-baslik" className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
        <h2 id="istek-baslik" className="text-lg font-semibold">
          Bekleyen rol istekleri ({requests.length})
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Eğitmen, jüri ve ekip üyeleri /kayit sayfasından kendisi kaydolur ve bir rol ister. İstek onaylanana kadar hesap hiçbir
          etkinlik yetkisi almaz. E-postası doğrulanmamış istek onaylanamaz.
        </p>
        <RoleRequestList requests={requests} showEvent decideAction={(id, d) => decideRoleRequestAction.bind(null, id, d)} canDecide={() => true} />
      </section>
      <section aria-labelledby="davet-baslik" className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
        <h2 id="davet-baslik" className="text-lg font-semibold">
          Kişi davet et
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Eğitmen, yardımcı eğitmen, jüri ve organizatörlerin hesabı davetle açılır (öğrenciler /kayit ile kendisi kaydolur). Kişiye
          72 saat geçerli, tek kullanımlık bir bağlantı gider; şifresini o bağlantıda belirleyene kadar giriş yapamaz. Bağlantı ve
          şifre bu sayfada gösterilmez.
        </p>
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
      </section>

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
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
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
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
          >
            {Object.entries(USER_STATUS_FILTERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="rounded-md bg-lime-300 px-4 py-2 font-semibold text-zinc-950 hover:bg-lime-200">
          Listele
        </button>
      </form>

      <p className="text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">
        {total} kullanıcı{pages > 1 ? ` · Sayfa ${page} / ${pages}` : ""}
      </p>

      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Aramaya uyan kullanıcı yok.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white/70 dark:divide-white/10 dark:border-white/10 dark:bg-white/5">
          {rows.map((u) => (
            <li key={u.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${u.isActive ? "" : "opacity-70"}`}>
              <div className="flex min-w-0 flex-col">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {u.name}
                  {u.isSystemAdmin && <Badge tone="violet">Yönetici</Badge>}
                  {!u.isActive && <Badge tone="red">Pasif</Badge>}
                  {u.invitePending ? (
                    <Badge tone="amber">Davet bekliyor</Badge>
                  ) : (
                    !u.emailVerifiedAt && <Badge tone="amber">E-posta doğrulanmadı</Badge>
                  )}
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
                    <SubmitButton variant={u.isActive ? "danger" : "secondary"} pendingText="…">
                      {u.isActive ? "Pasifleştir" : "Yeniden etkinleştir"}
                    </SubmitButton>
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

function Badge({ tone, children }: { tone: "violet" | "red" | "amber"; children: React.ReactNode }) {
  const tones = {
    violet: "bg-violet-100 text-violet-800 dark:bg-violet-400/15 dark:text-violet-200",
    red: "bg-red-100 text-red-800 dark:bg-red-400/15 dark:text-red-200",
    amber: "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

function Pagination({ query, page, pages }: { query: UserListQuery; page: number; pages: number }) {
  const link = "rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-white/5";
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
