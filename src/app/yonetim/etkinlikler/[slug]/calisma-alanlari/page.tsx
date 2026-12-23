import { Suspense } from "react";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea } from "@/components/form";
import { loadManagedEvent } from "@/modules/events/guard";
import { listWorkspaces } from "@/modules/workspaces/service";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { addWorkspaceAction, assignTeamAction, autoDistributeAction, removeWorkspaceAction, updateWorkspaceAction } from "./actions";

export default function WorkspacesPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/calisma-alanlari">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, canDo } = await loadManagedEvent(slug);
  if (!canDo("teams.view")) return <NoAccess />;
  const editable = canDo("teams.manage");
  const { spaces, teams, unassigned, totalCapacity, totalPeople } = await listWorkspaces(event.id);
  const spaceOptions = [{ value: "", label: "Atanmamış" }, ...spaces.map((s) => ({ value: s.id, label: `${s.name} (${s.free} boş)` }))];
  const shortfall = totalPeople - totalCapacity;

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Çalışma alanları"
        description="Jam sırasında takımların çalışacağı salonlar. Kapasite kişi sayısıdır; bir takım bölünmez. Takım üyeleri salonlarını takım sayfasında görür."
      >
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Salon" value={spaces.length} />
          <Stat label="Toplam kapasite" value={`${totalCapacity} kişi`} />
          <Stat label="Takımlardaki kişi" value={`${totalPeople} kişi`} />
          <Stat label="Atanmamış takım" value={unassigned.length} tone={unassigned.length > 0 && spaces.length > 0 ? "warn" : undefined} />
        </dl>
        {spaces.length > 0 && shortfall > 0 && (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/10 dark:text-amber-200">
            Toplam kapasite {shortfall} kişi eksik; bütün takımları yerleştirmek için salon ekleyin ya da kapasiteyi artırın.
          </p>
        )}

        {spaces.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz salon yok. Aşağıdan ekleyin.</p>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {spaces.map((s) => (
              <li key={s.id} className="flex flex-col gap-3 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{s.name}</p>
                    {s.location && <p className="text-sm text-zinc-600 dark:text-zinc-400">{s.location}</p>}
                  </div>
                  <p className="text-sm tabular-nums">
                    <span className="font-semibold">{s.used}</span> / {s.capacity} kişi
                  </p>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10"
                  role="img"
                  aria-label={`${s.name}: ${s.capacity} kişilik kapasitenin ${s.used} kişisi dolu`}
                >
                  <div className={`h-full rounded-full ${s.ratio >= 1 ? "bg-amber-500" : "bg-lime-500"}`} style={{ width: `${Math.round(s.ratio * 100)}%` }} />
                </div>
                {s.teams.length === 0 ? (
                  <p className="text-sm text-zinc-500">Bu salona henüz takım atanmadı.</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {s.teams.map((t) => (
                      <li key={t.id} className="rounded-full border border-zinc-300 px-2.5 py-0.5 text-sm dark:border-zinc-700">
                        {t.name} <span className="text-zinc-500">· {t.size}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {s.notes && <p className="text-xs text-zinc-500">{s.notes}</p>}
                {editable && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">Düzenle</summary>
                    <div className="mt-3 flex flex-col gap-3">
                      <ActionForm action={updateWorkspaceAction.bind(null, event.id, s.id)}>
                        <WorkspaceFields defaults={s} />
                        <SubmitButton>Kaydet</SubmitButton>
                      </ActionForm>
                      <ActionForm action={removeWorkspaceAction.bind(null, event.id, s.id)} className="flex">
                        <SubmitButton variant="danger" pendingText="Siliniyor…">
                          Salonu sil
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {editable && spaces.length > 0 && teams.length > 0 && (
        <Section
          title="Otomatik dağıt"
          description="Büyük takımlar önce yerleşir; her takım en çok boş yeri olan salona gider, böylece salonlar dengeli dolar. Hiçbir salona sığmayan takım atanmamış kalır."
        >
          <ActionForm action={autoDistributeAction.bind(null, event.id)} className="flex flex-col gap-3">
            <Checkbox name="keepExisting" label="Atanmış takımlar yerinde kalsın; yalnızca atanmamışları dağıt" defaultChecked />
            <SubmitButton pendingText="Dağıtılıyor…">Takımları dağıt</SubmitButton>
          </ActionForm>
        </Section>
      )}

      {teams.length > 0 && spaces.length > 0 && (
        <Section title="Takım atamaları" description="Takımı başka bir salona taşımak ya da salondan çıkarmak için seçip kaydedin. Kapasiteyi aşan atama reddedilir.">
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {teams.map((t) => (
              <li key={t.id} className="flex flex-wrap items-end justify-between gap-3 py-3">
                <p className="text-sm">
                  <span className="font-medium">{t.name}</span> <span className="text-zinc-500">· {t.size} kişi</span>
                </p>
                {editable ? (
                  <ActionForm action={assignTeamAction.bind(null, event.id, t.id)} className="flex flex-wrap items-end gap-2">
                    <Select name="workspaceId" label="Salon" options={spaceOptions} defaultValue={t.workspaceId ?? ""} />
                    <SubmitButton variant="secondary" pendingText="…">
                      Kaydet
                    </SubmitButton>
                  </ActionForm>
                ) : (
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">{spaces.find((s) => s.id === t.workspaceId)?.name ?? "Atanmamış"}</span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {editable && (
        <Section title="Salon ekle">
          <ActionForm action={addWorkspaceAction.bind(null, event.id)} resetOnSuccess>
            <WorkspaceFields />
            <SubmitButton>Ekle</SubmitButton>
          </ActionForm>
        </Section>
      )}
    </div>
  );
}

function WorkspaceFields({ defaults }: { defaults?: { name: string; location: string; capacity: number; notes: string } }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field name="name" label="Salon adı" defaultValue={defaults?.name} />
        <Field name="capacity" label="Kapasite (kişi)" type="number" inputMode="numeric" min={1} max={500} defaultValue={defaults?.capacity} />
      </div>
      <Field name="location" label="Yer" required={false} defaultValue={defaults?.location} hint="Ör. Mühendislik Fakültesi B blok, 2. kat" />
      <TextArea name="notes" label="Not" required={false} defaultValue={defaults?.notes} hint="Takımların göreceği bilgi: priz, projeksiyon, açılış saati…" />
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: "warn" }) {
  return (
    <div className={`rounded-md border p-3 ${tone === "warn" ? "border-amber-300 dark:border-amber-400/40" : "border-zinc-200 dark:border-zinc-800"}`}>
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
