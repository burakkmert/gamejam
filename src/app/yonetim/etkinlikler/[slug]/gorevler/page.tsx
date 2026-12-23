import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/form";
import type { OrganizerTaskStatus } from "@/generated/prisma/client";
import { isOverdue, TASK_STATUS_LABELS } from "@/modules/budget/rules";
import { listOrganizers, listOrganizerTasks } from "@/modules/budget/service";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { addTaskAction, removeTaskAction, setTaskStatusAction } from "../butce/actions";

export default function TasksPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/gorevler">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

const COLUMNS: readonly OrganizerTaskStatus[] = ["TODO", "IN_PROGRESS", "DONE"];
const COLUMN_STYLES: Record<OrganizerTaskStatus, string> = {
  TODO: "border-t-rose-400",
  IN_PROGRESS: "border-t-amber-400",
  DONE: "border-t-emerald-400",
};
const NEXT: Record<OrganizerTaskStatus, { to: OrganizerTaskStatus; label: string }[]> = {
  TODO: [{ to: "IN_PROGRESS", label: "Başla" }],
  IN_PROGRESS: [
    { to: "DONE", label: "Tamamla" },
    { to: "TODO", label: "Geri al" },
  ],
  DONE: [{ to: "IN_PROGRESS", label: "Yeniden aç" }],
};

const dateLabel = (d: Date) => d.toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, canDo } = await loadManagedEvent(slug);
  if (!canDo("reports.view")) return <NoAccess />;
  const editable = canDo("budget.manage");

  const [tasks, organizers] = await Promise.all([listOrganizerTasks(event.id), listOrganizers(event.id)]);
  const now = new Date();
  const overdue = tasks.filter((t) => isOverdue(t, now)).length;

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Organizatör görevleri"
        description={`${tasks.filter((t) => t.status === "DONE").length} / ${tasks.length} görev tamamlandı${overdue > 0 ? ` · ${overdue} görevin süresi geçti` : ""}.`}
      >
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((status) => {
            const list = tasks.filter((t) => t.status === status);
            return (
              <div key={status} className={`flex flex-col gap-3 rounded-lg border border-t-4 border-zinc-200 p-3 dark:border-zinc-800 ${COLUMN_STYLES[status]}`}>
                <h3 className="text-sm font-medium">
                  {TASK_STATUS_LABELS[status]} <span className="text-zinc-500">({list.length})</span>
                </h3>
                {list.length === 0 && <p className="text-xs text-zinc-500">Görev yok.</p>}
                {list.map((t) => {
                  const late = isOverdue(t, now);
                  return (
                    <article key={t.id} className="flex flex-col gap-2 rounded-md border border-zinc-200 bg-white/60 p-3 text-sm dark:border-zinc-800 dark:bg-white/5">
                      <p className="font-medium">{t.title}</p>
                      {t.description && <p className="whitespace-pre-line text-xs text-zinc-600 dark:text-zinc-400">{t.description}</p>}
                      <p className="text-xs text-zinc-500">
                        {t.assignee ? t.assignee.name : "Sorumlu yok"}
                        {t.dueAt && (
                          <span className={late ? " font-medium text-rose-700 dark:text-rose-300" : ""}>
                            {" "}
                            · son tarih {dateLabel(t.dueAt)}
                            {late && " (gecikti)"}
                          </span>
                        )}
                        {t.completedAt && ` · tamamlandı ${dateLabel(t.completedAt)}`}
                      </p>
                      {editable && (
                        <div className="flex flex-wrap gap-2">
                          {NEXT[status].map((n) => (
                            <ActionForm key={n.to} action={setTaskStatusAction.bind(null, event.id, t.id)} className="inline-flex">
                              <input type="hidden" name="status" value={n.to} />
                              <SubmitButton variant="secondary" pendingText="…">
                                {n.label}
                              </SubmitButton>
                            </ActionForm>
                          ))}
                          <ActionForm action={removeTaskAction.bind(null, event.id, t.id)} className="inline-flex">
                            <SubmitButton variant="danger" pendingText="…">
                              Sil
                            </SubmitButton>
                          </ActionForm>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            );
          })}
        </div>

        {editable && (
          <ActionForm action={addTaskAction.bind(null, event.id)} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field name="title" label="Görev" hint="Ör. Salon rezervasyonunu yap" />
              <Select
                name="assigneeId"
                label="Sorumlu"
                options={[{ value: "", label: "Sonra atanacak" }, ...organizers.map((o) => ({ value: o.id, label: o.name }))]}
              />
              <Field name="dueAt" label="Son tarih" type="date" required={false} />
            </div>
            <TextArea name="description" label="Açıklama" rows={2} />
            <SubmitButton>Görev ekle</SubmitButton>
          </ActionForm>
        )}
      </Section>
    </div>
  );
}
