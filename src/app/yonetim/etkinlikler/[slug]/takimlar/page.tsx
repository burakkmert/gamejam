import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { loadManagedEvent } from "@/modules/events/guard";
import { CATEGORY_SHORT, type GeneratedTeam } from "@/modules/teams/rules";
import { getTeamSettings, listRuns, listTeamChanges, listTeams, teamCandidates } from "@/modules/teams/service";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { addMemberAction, applyRunAction, moveMemberAction, previewTeamsAction, removeMemberAction, saveTeamSettingsAction } from "./actions";

const RUN_STATUS = { PREVIEW: "Önizleme", APPLIED: "Uygulandı", DISCARDED: "Kullanılmadı" } as const;
const CHANGE_LABELS = { ADDED: "eklendi", MOVED: "taşındı", REMOVED: "çıkarıldı" } as const;

export default function TeamsAdminPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/takimlar">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

function TeamList({ teams }: { teams: GeneratedTeam[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {teams.map((t) => (
        <div key={t.name} className="rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800">
          <p className="font-medium">
            {t.name} <span className="text-xs text-zinc-500">({t.members.length} kişi)</span>
          </p>
          <ul className="mt-1">
            {t.members.map((m) => (
              <li key={m.userId}>
                {m.name} <span className="text-xs text-zinc-500">· {CATEGORY_SHORT[m.category]}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, allowed, canDo } = await loadManagedEvent(slug);
  if (!allowed) return <NoAccess />;
  const editable = canDo("teams.manage");

  const [settings, candidates, runs, teams, changes] = await Promise.all([
    getTeamSettings(event.id),
    teamCandidates(event.id),
    listRuns(event.id),
    listTeams(event.id),
    listTeamChanges(event.id),
  ]);
  const preview = teams.length === 0 ? runs.find((r) => r.status === "PREVIEW") : undefined;
  const programmers = candidates.eligible.filter((c) => c.category === "PROGRAMMER").length;
  const designers = candidates.eligible.length - programmers;
  const members = teams.flatMap((t) => t.members.map((m) => ({ ...m, teamName: t.name })));
  const assigned = new Set(members.map((m) => m.userId));
  const unassigned = candidates.eligible.filter((c) => !assigned.has(c.userId));
  const teamOptions = teams.map((t) => ({ value: t.id, label: `${t.name} (${t.members.length})` }));
  const memberOptions = members.map((m) => ({ value: m.userId, label: `${m.user.name} — ${m.teamName}` }));

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Takım ayarları"
        description="Her takıma en az bu kadar programcı ve tasarımcı verilir; artan kişiler büyüklük sınırına kadar en kalabalık olmayan takıma eklenir."
      >
        <ActionForm action={saveTeamSettingsAction.bind(null, event.id)} className="grid gap-3 sm:grid-cols-4">
          <Field name="teamCount" label="Takım sayısı" type="number" min={1} max={50} defaultValue={settings.teamCount} disabled={!editable} />
          <Field name="programmersPerTeam" label="Takım başına programcı" type="number" min={0} max={10} defaultValue={settings.programmersPerTeam} disabled={!editable} />
          <Field name="designersPerTeam" label="Takım başına tasarımcı" type="number" min={0} max={10} defaultValue={settings.designersPerTeam} disabled={!editable} />
          <Field name="maxTeamSize" label="En fazla kişi" type="number" min={1} max={20} defaultValue={settings.maxTeamSize} disabled={!editable} />
          {editable && (
            <div className="sm:col-span-4">
              <SubmitButton variant="secondary" pendingText="Kaydediliyor…">Ayarları kaydet</SubmitButton>
            </div>
          )}
        </ActionForm>
      </Section>

      <Section
        title={`Uygun katılımcılar: ${candidates.eligible.length} (${programmers} programcı, ${designers} tasarımcı)`}
        description="Katılımını onaylamış ve devam koşulunu sağlayan katılımcılar takımlara dağıtılır."
      >
        {candidates.excluded.length > 0 ? (
          <div className="text-sm">
            <p className="font-medium">Dağıtıma girmeyenler ({candidates.excluded.length})</p>
            <ul className="list-disc pl-5 text-zinc-600 dark:text-zinc-400">
              {candidates.excluded.map((x) => (
                <li key={x.userId}>
                  {x.name} — {x.reason}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-zinc-500">Tüm katılımcılar uygun.</p>
        )}
      </Section>

      {teams.length === 0 && (
        <Section
          title="Takımları oluştur"
          description="Önce önizleme oluşturulur; onaylayana kadar takımlar kurulmaz. Beğenmezseniz yeniden oluşturabilirsiniz. Her deneme saklanır."
        >
          {editable && (
            <div className="flex flex-wrap gap-3">
              <ActionForm action={previewTeamsAction.bind(null, event.id)}>
                <SubmitButton variant={preview ? "secondary" : "primary"} pendingText="Oluşturuluyor…">
                  {preview ? "Yeniden oluştur" : "Önizleme oluştur"}
                </SubmitButton>
              </ActionForm>
              {preview && (
                <ActionForm action={applyRunAction.bind(null, event.id, preview.id)}>
                  <SubmitButton pendingText="Kuruluyor…">Bu önizlemeyi onayla</SubmitButton>
                </ActionForm>
              )}
            </div>
          )}
          {preview ? <TeamList teams={preview.teams} /> : <p className="text-sm text-zinc-500">Henüz önizleme yok.</p>}
        </Section>
      )}

      {teams.length > 0 && (
        <Section title={`Takımlar (${teams.length})`} description="Kurulmuş takımlar. Değişiklikler gerekçeyle kaydedilir.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((t) => (
              <div key={t.id} className="rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800">
                <Link href={`/etkinlik/${slug}/takim/${t.id}`} className="font-medium hover:underline">
                  {t.name}
                </Link>{" "}
                <span className="text-xs text-zinc-500">({t.members.length} kişi)</span>
                <ul className="mt-1">
                  {t.members.map((m) => (
                    <li key={m.id}>
                      {m.user.name} <span className="text-xs text-zinc-500">· {CATEGORY_SHORT[m.category]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {editable && (
            <div className="grid gap-6 border-t border-zinc-200 pt-4 lg:grid-cols-3 dark:border-zinc-800">
              <ActionForm action={moveMemberAction.bind(null, event.id)} resetOnSuccess>
                <p className="text-sm font-medium">Üye taşı</p>
                <Select name="userId" label="Kişi" options={[{ value: "", label: "Seçin" }, ...memberOptions]} />
                <Select name="toTeamId" label="Yeni takım" options={[{ value: "", label: "Seçin" }, ...teamOptions]} />
                <Field name="reason" label="Gerekçe" />
                <SubmitButton variant="secondary" pendingText="Taşınıyor…">Taşı</SubmitButton>
              </ActionForm>
              <ActionForm action={removeMemberAction.bind(null, event.id)} resetOnSuccess>
                <p className="text-sm font-medium">Takımdan çıkar (ayrılan katılımcı)</p>
                <Select name="userId" label="Kişi" options={[{ value: "", label: "Seçin" }, ...memberOptions]} />
                <Field name="reason" label="Gerekçe" />
                <SubmitButton variant="danger" pendingText="Çıkarılıyor…">Çıkar</SubmitButton>
              </ActionForm>
              <ActionForm action={addMemberAction.bind(null, event.id)} resetOnSuccess>
                <p className="text-sm font-medium">Takımsız katılımcıyı ekle</p>
                <Select
                  name="userId"
                  label="Kişi"
                  options={[{ value: "", label: unassigned.length ? "Seçin" : "Takımsız uygun kişi yok" }, ...unassigned.map((c) => ({ value: c.userId, label: `${c.name} · ${CATEGORY_SHORT[c.category]}` }))]}
                />
                <Select name="toTeamId" label="Takım" options={[{ value: "", label: "Seçin" }, ...teamOptions]} />
                <Field name="reason" label="Gerekçe" />
                <SubmitButton variant="secondary" pendingText="Ekleniyor…">Ekle</SubmitButton>
              </ActionForm>
            </div>
          )}
        </Section>
      )}

      <Section title="Değişiklik kaydı" description="Elle yapılan bütün takım değişiklikleri.">
        {changes.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz değişiklik yok.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {changes.map((c) => (
              <li key={c.id}>
                <span className="text-xs text-zinc-500">{formatDateTime(c.createdAt)}</span> · {c.user.name}{" "}
                {c.fromTeamName && c.toTeamName
                  ? `${c.fromTeamName} → ${c.toTeamName}`
                  : (c.toTeamName ?? c.fromTeamName)}{" "}
                {CHANGE_LABELS[c.action]} — “{c.reason}” <span className="text-xs text-zinc-500">({c.changedBy.name})</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Oluşturma denemeleri" description="Her önizleme ayarlarıyla birlikte saklanır.">
        {runs.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz deneme yok.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {runs.map((r) => (
              <li key={r.id}>
                {formatDateTime(r.createdAt)} · {r.createdBy.name} · {r.teams.length} takım ·{" "}
                <span className="font-medium">{RUN_STATUS[r.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
