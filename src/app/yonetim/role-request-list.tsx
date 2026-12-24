// Bekleyen rol istekleri listesi: Kullanıcılar (sistem yöneticisi) ve etkinliğin Roller sayfası (organizatör) kullanır.
// Karar düğmeleri yalnızca görünüm içindir; yetki, sunucudaki decideRoleRequest… fonksiyonlarında yeniden denetlenir.

import type { EventRole } from "@/generated/prisma/client";
import { ActionForm, SubmitButton } from "@/components/form";
import type { FormAction } from "@/lib/form-state";
import { formatDate } from "@/lib/datetime";
import { ROLE_LABELS } from "@/modules/events/labels";

export interface RoleRequestRow {
  id: string;
  role: EventRole;
  createdAt: Date;
  event: { name: string };
  user: { name: string; email: string; emailVerifiedAt: Date | null };
}

export function RoleRequestList({
  requests,
  showEvent,
  decideAction,
  canDecide,
}: {
  requests: RoleRequestRow[];
  showEvent: boolean;
  decideAction: (id: string, decision: "approve" | "reject") => FormAction;
  canDecide: (role: EventRole) => boolean;
}) {
  if (requests.length === 0) return <p className="text-sm text-zinc-600 dark:text-zinc-400">Bekleyen istek yok.</p>;
  return (
    <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {requests.map((r) => {
        const decidable = canDecide(r.role);
        const verified = Boolean(r.user.emailVerifiedAt);
        return (
          <li key={r.id} className="flex flex-col gap-2 px-4 py-3" aria-label={`${r.user.name} rol isteği`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {r.user.name}
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
                    Onay bekliyor
                  </span>
                  {!verified && (
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-white/10 dark:text-zinc-300">
                      E-posta doğrulanmadı
                    </span>
                  )}
                </p>
                <p className="text-xs text-zinc-500">
                  {r.user.email} · {formatDate(r.createdAt)}
                </p>
              </div>
              <p className="text-sm">
                <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{ROLE_LABELS[r.role]}</span>
                {showEvent && <span className="ml-2 text-zinc-600 dark:text-zinc-400">{r.event.name}</span>}
              </p>
            </div>
            {decidable ? (
              <div className="flex flex-wrap items-start gap-3">
                {verified ? (
                  <ActionForm action={decideAction(r.id, "approve")} className="flex flex-col gap-2">
                    <SubmitButton pendingText="Onaylanıyor…">Onayla</SubmitButton>
                  </ActionForm>
                ) : (
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">E-posta doğrulanınca onaylanabilir.</p>
                )}
                <ActionForm action={decideAction(r.id, "reject")} className="flex flex-col gap-2">
                  <SubmitButton variant="danger" pendingText="Reddediliyor…">
                    Reddet
                  </SubmitButton>
                </ActionForm>
              </div>
            ) : (
              <p className="text-xs text-zinc-600 dark:text-zinc-400">Organizatör rolü isteğini sistem yöneticisi karara bağlar.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
