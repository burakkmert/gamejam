import type { Metadata } from "next";
import { EventThemeBand } from "@/components/event-theme-band";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ActionForm, Field, FileField, Select, SubmitButton, TextArea } from "@/components/form";
import { RoomPageHead } from "@/components/room/page-head";
import { formatDateTime } from "@/lib/datetime";
import { NotFoundError } from "@/lib/errors";
import { fileUrl } from "@/lib/storage/files";
import { CREATIVE_KIND_LABELS } from "@/modules/creative/rules";
import { teamCreativeInputs } from "@/modules/creative/service";
import { TASK_STATUS_LABELS, TICKET_STATUS_LABELS } from "@/modules/jam/rules";
import { CATEGORY_SHORT } from "@/modules/teams/rules";
import { loadTeamWorkspace } from "@/modules/teams/service";
import { loadEventMember } from "@/modules/trainings/guard";
import { addDevlogAction, addTaskAction, assignTaskAction, openTicketAction, taskStatusAction, updateTeamAction } from "./actions";
import { teamWorkspace } from "@/modules/workspaces/service";

export const metadata: Metadata = { title: "Takım çalışma alanı" };

const STATUSES = ["TODO", "DOING", "DONE"] as const;

export default function TeamWorkspacePage({ params }: PageProps<"/etkinlik/[slug]/takim/[teamId]">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="gj-kart flex flex-col gap-3 p-5">
      <h2 className="text-xl font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

async function Content({ params }: { params: Promise<{ slug: string; teamId: string }> }) {
  const { slug, teamId } = await params;
  const { event, actor } = await loadEventMember(slug, "event.view");

  // Üyelik her istekte yeniden okunur: takımdan çıkarılan kişi bir sonraki istekte 404 alır (kabul testi 12).
  const workspace = await loadTeamWorkspace(actor, teamId).catch((err: unknown) => {
    if (err instanceof NotFoundError) notFound();
    throw err;
  });
  const { team, isMember, canEdit } = workspace;
  // Yaratıcı girdiler yalnızca takım arkadaşlarına görünür; organizatör ve eğitmen göremez.
  const [inputs, room] = await Promise.all([isMember ? teamCreativeInputs(event.id, actor.userId) : Promise.resolve([]), teamWorkspace(team.id)]);
  const memberOptions = [{ value: "", label: "Atanmamış" }, ...team.members.map((m) => ({ value: m.userId, label: m.user.name }))];

  return (
    <>
      <RoomPageHead
        zone="desks"
        name="Takım çalışma alanı"
        title={team.name}
        lead={team.members.map((m) => `${m.user.name} (${CATEGORY_SHORT[m.category]})`).join(" · ")}
      >
        <div className="flex flex-wrap items-center gap-3">
          {team.logoFileId && (
            // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
            <img src={fileUrl(team.logoFileId)} alt={`${team.name} logosu`} className="size-16 rounded-2xl border-2 border-[var(--oda-kenar)] object-cover" />
          )}
          <EventThemeBand event={event} />
          <Link href={`/etkinlik/${slug}/jam`} className="w-fit text-sm font-bold underline-offset-4 hover:underline">
            ← Game Jam
          </Link>
          <Link href={`/etkinlik/${slug}/takim/${team.id}/oyun`} className="gj-dugme text-sm">
            Oyun teslimi →
          </Link>
          {team.githubUrl && (
            <a href={team.githubUrl} target="_blank" rel="noopener noreferrer nofollow" className="gj-dugme-cizgi text-sm">
              GitHub deposu
            </a>
          )}
        </div>
      </RoomPageHead>

      <div className="gj-kart flex items-start gap-3 px-5 py-4">
        <span aria-hidden className="text-xl">
          📍
        </span>
        <div className="text-sm">
          <p className="font-bold">Çalışma alanı</p>
          {room ? (
            <>
              <p>
                {room.name}
                {room.location && <span className="text-zinc-600 dark:text-zinc-400"> · {room.location}</span>}
              </p>
              {room.notes && <p className="text-zinc-600 dark:text-zinc-400">{room.notes}</p>}
            </>
          ) : (
            <p className="text-zinc-600 dark:text-zinc-400">Henüz salon atanmadı; organizasyon ekibi jam öncesinde duyuracak.</p>
          )}
        </div>
      </div>

      {!isMember && (
        <p className="rounded-2xl border-2 border-[var(--oda-kenar)] bg-[var(--oda-kart)] px-4 py-2.5 text-sm">
          Bu takımı destek/yönetim yetkinizle görüntülüyorsunuz; değişiklik yalnızca takım üyelerine açıktır.
        </p>
      )}

      <Box title="Görev panosu">
        <div className="grid gap-4 md:grid-cols-3">
          {STATUSES.map((status) => (
            <div key={status} className="flex flex-col gap-2 rounded-2xl bg-[var(--oda-kart)] p-3">
              <p className="text-sm font-extrabold">
                {TASK_STATUS_LABELS[status]} ({team.tasks.filter((t) => t.status === status).length})
              </p>
              {team.tasks
                .filter((t) => t.status === status)
                .map((t) => (
                  <div key={t.id} className="gj-kart flex flex-col gap-2 p-3 text-sm">
                    <span className="font-bold">{t.title}</span>
                    <span className="text-xs text-zinc-500">{t.assignee ? t.assignee.name : "Atanmamış"}</span>
                    {canEdit && (
                      <>
                        <ActionForm action={taskStatusAction.bind(null, event.id, t.id)} className="flex flex-wrap gap-1">
                          {STATUSES.filter((s) => s !== status).map((s) => (
                            <SubmitButton key={s} name="status" value={s} variant="secondary">
                              → {TASK_STATUS_LABELS[s]}
                            </SubmitButton>
                          ))}
                        </ActionForm>
                        <ActionForm action={assignTaskAction.bind(null, event.id, t.id)} className="flex items-end gap-1">
                          <Select name="assigneeId" label="Atanan" options={memberOptions} defaultValue={t.assigneeId ?? ""} />
                          <SubmitButton variant="secondary">Ata</SubmitButton>
                        </ActionForm>
                      </>
                    )}
                  </div>
                ))}
            </div>
          ))}
        </div>
        {canEdit && (
          <ActionForm action={addTaskAction.bind(null, event.id, team.id)} className="grid gap-3 sm:grid-cols-3" resetOnSuccess>
            <Field name="title" label="Yeni görev" />
            <Select name="assigneeId" label="Atanan" options={memberOptions} />
            <div className="flex items-end">
              <SubmitButton pendingText="Ekleniyor…">Görev ekle</SubmitButton>
            </div>
          </ActionForm>
        )}
      </Box>

      {isMember && (
        <Box title="Takımın yaratıcı girdileri">
          <p className="text-xs text-zinc-500">Bu girdileri yalnızca takım üyeleri görür.</p>
          {inputs.length === 0 ? (
            <p className="text-sm text-zinc-500">Henüz girdi yok.</p>
          ) : (
            <ul className="flex flex-wrap gap-2 text-sm">
              {inputs.map((i) => (
                <li key={i.id} className="flex items-center gap-2 rounded-full border-2 border-[var(--oda-kenar)] px-3 py-1">
                  {i.type.kind === "COLOR" && <span className="inline-block h-4 w-4 rounded" style={{ backgroundColor: i.value }} aria-hidden />}
                  <span>{i.value}</span>
                  <span className="text-xs text-zinc-500">
                    {CREATIVE_KIND_LABELS[i.type.kind]} · {i.user.name}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Box>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Box title="Devlog">
          {canEdit && (
            <ActionForm action={addDevlogAction.bind(null, event.id, team.id)} resetOnSuccess>
              <Field name="title" label="Başlık" />
              <TextArea name="body" label="Bugün neler yaptınız?" rows={3} />
              <SubmitButton pendingText="Yayınlanıyor…">Yayınla</SubmitButton>
            </ActionForm>
          )}
          {team.devlogs.length === 0 ? (
            <p className="text-sm text-zinc-500">Henüz devlog yok.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {team.devlogs.map((d) => (
                <li key={d.id} className="text-sm">
                  <p className="font-bold">{d.title}</p>
                  <p className="text-xs text-zinc-500">
                    {d.author.name} · {formatDateTime(d.createdAt)}
                  </p>
                  <p className="mt-1 whitespace-pre-line">{d.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Box>

        <Box title="Destek talepleri">
          {canEdit && (
            <ActionForm action={openTicketAction.bind(null, event.id, team.id)} resetOnSuccess>
              <Field name="title" label="Konu" />
              <TextArea name="body" label="Sorun" rows={3} />
              <SubmitButton pendingText="Gönderiliyor…">Talep aç</SubmitButton>
            </ActionForm>
          )}
          {team.tickets.length === 0 ? (
            <p className="text-sm text-zinc-500">Talep yok.</p>
          ) : (
            <ul className="flex flex-col gap-3 text-sm">
              {team.tickets.map((t) => (
                <li key={t.id}>
                  <p className="font-bold">
                    {t.title} <span className="gj-cip ml-1">{TICKET_STATUS_LABELS[t.status]}</span>
                  </p>
                  <p className="text-xs text-zinc-500">
                    {t.openedBy.name} · {formatDateTime(t.createdAt)}
                    {t.claimedBy ? ` · Üstlenen: ${t.claimedBy.name}` : ""}
                  </p>
                  <p className="whitespace-pre-line">{t.body}</p>
                  {t.resolution && <p className="mt-1 text-emerald-800 dark:text-emerald-300">Çözüm: {t.resolution}</p>}
                </li>
              ))}
            </ul>
          )}
        </Box>
      </div>

      {canEdit && (
        <Box title="Takım profili">
          <ActionForm action={updateTeamAction.bind(null, event.id, team.id)} upload={{ islem: "takim", args: [event.id, team.id] }} className="grid gap-3 sm:grid-cols-2">
            <Field name="name" label="Takım adı" defaultValue={team.name} />
            <Field name="githubUrl" label="GitHub deposu" defaultValue={team.githubUrl ?? ""} hint="https://github.com/kullanici/depo" />
            <FileField name="logo" label="Logo (isteğe bağlı)" accept="image/png,image/jpeg,image/webp" hint="PNG, JPG ya da WEBP." />
            <div className="flex items-end">
              <SubmitButton pendingText="Kaydediliyor…">Kaydet</SubmitButton>
            </div>
          </ActionForm>
        </Box>
      )}
    </>
  );
}
