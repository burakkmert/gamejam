import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { prisma } from "@/lib/db";
import { isInvitePending } from "@/modules/accounts/invite-rules";
import { canDecideRoleRequest } from "@/modules/accounts/role-request-rules";
import { listEventRoleRequests } from "@/modules/accounts/role-requests";
import { ASSIGNABLE_ROLES } from "@/modules/events/event.schema";
import { loadManagedEvent } from "@/modules/events/guard";
import { ROLE_LABELS } from "@/modules/events/labels";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { RoleRequestList } from "../../../role-request-list";
import { assignRoleAction, decideRoleRequestAction, removeRoleAction, resendInviteAction } from "../actions";

export default function EventRolesPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/roller">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, allowed, canDo, actor } = await loadManagedEvent(slug);
  if (!allowed) return <NoAccess />;
  const canAssign = canDo("event.roles.assign");

  const assignments = await prisma.eventRoleAssignment.findMany({
    where: { eventId: event.id },
    include: { user: { select: { id: true, name: true, email: true, passwordHash: true, isActive: true } } },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });

  const requests = canAssign ? await listEventRoleRequests(actor) : [];
  const decider = { isSystemAdmin: actor.isSystemAdmin, organizesEvent: actor.roles.includes("ORGANIZER") };

  return (
    <div className="flex flex-col gap-6">
      {canAssign && (
        <Section
          title={`Bekleyen rol istekleri (${requests.length})`}
          description="Kayıt sırasında bu etkinlik için rol isteyen kişiler. Onaylanana kadar hiçbir yetkileri yoktur; e-postası doğrulanmamış istek onaylanamaz."
        >
          <RoleRequestList
            requests={requests}
            showEvent={false}
            decideAction={(id, d) => decideRoleRequestAction.bind(null, event.id, id, d)}
            canDecide={(role) => canDecideRoleRequest(decider, role)}
          />
        </Section>
      )}
      <Section title="Rol atamaları" description="Bir kişinin aynı etkinlikte birden fazla rolü olabilir. Etkinliğin son organizatörü kaldırılamaz.">
        {!canAssign && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {assignments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {a.user.name}
                  {isInvitePending(a.user) && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
                      Davet bekliyor
                    </span>
                  )}
                </p>
                <p className="text-xs text-zinc-500">{a.user.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {canAssign && isInvitePending(a.user) && (
                  <ActionForm action={resendInviteAction.bind(null, event.id, a.user.id)} className="flex items-center gap-2">
                    <SubmitButton variant="secondary" pendingText="Gönderiliyor…">
                      Daveti yeniden gönder
                    </SubmitButton>
                  </ActionForm>
                )}
                <span className="rounded bg-zinc-100 px-2 py-0.5 text-sm dark:bg-zinc-800">{ROLE_LABELS[a.role]}</span>
                {canAssign && (
                  <ActionForm action={removeRoleAction.bind(null, event.id, a.id)} className="flex items-center gap-2">
                    <SubmitButton variant="danger" pendingText="Kaldırılıyor…">
                      Kaldır
                    </SubmitButton>
                  </ActionForm>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {canAssign && (
        <Section
          title="Rol ata"
          description="Kişinin hesabı varsa yalnızca rol atanır. Hesabı yoksa ad soyadını da girin: hesap açılır, rol verilir ve kişiye 72 saat geçerli bir davet bağlantısı e-postayla gider. Katılımcı ve başvuru sahibi rolleri başvuru sürecinde kendiliğinden verilir."
        >
          <ActionForm action={assignRoleAction.bind(null, event.id)} resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="email" label="E-posta" type="email" />
              <Field name="name" label="Ad soyad (hesabı yoksa)" required={false} hint="Yalnızca hesabı olmayan kişiyi davet ederken gerekir." />
              <Select
                name="role"
                label="Rol"
                options={ASSIGNABLE_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
              />
            </div>
            <SubmitButton pendingText="Atanıyor…">Rolü ata ya da davet et</SubmitButton>
          </ActionForm>
        </Section>
      )}
    </div>
  );
}
