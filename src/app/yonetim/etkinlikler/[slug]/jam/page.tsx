import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, SubmitButton, TextArea } from "@/components/form";
import { formatDateTime, toLocalInput } from "@/lib/datetime";
import { loadManagedEvent } from "@/modules/events/guard";
import { isThemeRevealed } from "@/modules/jam/rules";
import { GAME_STATUS_LABELS } from "@/modules/games/rules";
import { getJamThemeForManager, getJamTiming, listTickets } from "@/modules/jam/service";
import { teamStatusBoard } from "@/modules/teams/service";
import { Loading, NoAccess, ReadOnlyNotice, Section } from "../../ui";
import { extendDeadlineAction, saveJamThemeAction } from "./actions";

export default function JamAdminPage({ params }: PageProps<"/yonetim/etkinlikler/[slug]/jam">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, allowed, canDo } = await loadManagedEvent(slug);
  if (!allowed) return <NoAccess />;
  const editable = canDo("jam.manage");

  const [theme, timing, board, tickets] = await Promise.all([
    getJamThemeForManager(event.id),
    getJamTiming(event.id),
    teamStatusBoard(event.id),
    listTickets(event.id),
  ]);
  const now = new Date();
  const revealed = theme ? isThemeRevealed(theme, now) : false;
  const openTickets = tickets.filter((t) => t.status !== "RESOLVED").length;

  return (
    <div className="flex flex-col gap-6">
      {!editable && <ReadOnlyNotice archived={event.status === "ARCHIVED"} />}

      <Section
        title="Jam teması"
        description="Tema açıklanma zamanına kadar API'den ve sayfalardan hiçbir şekilde dönmez; yalnızca organizatörler görür. Zamanı gelince otomatik görünür ve katılımcılara e-posta gider."
      >
        {theme && (
          <p className="text-sm">
            Durum:{" "}
            {revealed ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900 font-bold">Açıklandı</span>
            ) : (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 font-bold">Gizli</span>
            )}{" "}
            · Açıklanma: {formatDateTime(theme.revealAt)}
            {theme.notifiedAt ? ` · Bildirim: ${formatDateTime(theme.notifiedAt)}` : ""} · Son değiştiren: {theme.updatedBy.name}
          </p>
        )}
        <ActionForm action={saveJamThemeAction.bind(null, event.id)}>
          <Field name="title" label="Tema" defaultValue={theme?.title ?? ""} disabled={!editable} />
          <TextArea name="description" label="Açıklama" defaultValue={theme?.description ?? ""} rows={3} disabled={!editable} />
          <Field
            name="revealAt"
            label="Açıklanma zamanı"
            type="datetime-local"
            defaultValue={toLocalInput(theme?.revealAt ?? timing.startsAt ?? now)}
            disabled={!editable}
          />
          {editable && <SubmitButton pendingText="Kaydediliyor…">Temayı kaydet</SubmitButton>}
        </ActionForm>
      </Section>

      <Section title="Teslim süresi" description="Son tarih sunucu saatine göre uygulanır. Uzatma yalnızca ileriye yapılır ve gerekçesiyle kaydedilir.">
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-zinc-500">Yarışma başlangıcı</dt>
            <dd>{timing.startsAt ? formatDateTime(timing.startsAt) : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">Takvimdeki bitiş</dt>
            <dd>{timing.endsAt ? formatDateTime(timing.endsAt) : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-500">Geçerli son tarih</dt>
            <dd className="font-medium">
              {timing.deadline ? formatDateTime(timing.deadline) : "—"}
              {timing.extended && timing.endsAt && timing.extended > timing.endsAt ? " (uzatıldı)" : ""}
            </dd>
          </div>
        </dl>
        {editable && timing.deadline && (
          <ActionForm action={extendDeadlineAction.bind(null, event.id)} className="grid gap-3 sm:grid-cols-3">
            <Field name="deadline" label="Yeni son tarih" type="datetime-local" defaultValue={toLocalInput(new Date(timing.deadline.getTime() + 60 * 60 * 1000))} />
            <Field name="reason" label="Gerekçe" />
            <div className="flex items-end">
              <SubmitButton variant="secondary" pendingText="Uzatılıyor…">Süreyi uzat</SubmitButton>
            </div>
          </ActionForm>
        )}
      </Section>

      <Section title="Takımların durumu" description={`Açık destek talebi: ${openTickets}. Ayrıntılı teslim listesi Teslimler sekmesinde.`}>
        {board.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz takım kurulmadı.</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1 pr-3">Takım</th>
                  <th className="py-1 pr-3">Üye</th>
                  <th className="py-1 pr-3">Görevler (yapılacak / yapılıyor / bitti)</th>
                  <th className="py-1 pr-3">Devlog</th>
                  <th className="py-1 pr-3">GitHub</th>
                  <th className="py-1 pr-3">Açık talep</th>
                  <th className="py-1 pr-3">Teslim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--oda-kenar)]">
                {board.map((t) => (
                  <tr key={t.id}>
                    <td className="py-1 pr-3">
                      <Link href={`/etkinlik/${slug}/takim/${t.id}`} className="hover:underline">
                        {t.name}
                      </Link>
                    </td>
                    <td className="py-1 pr-3">{t.members}</td>
                    <td className="py-1 pr-3 tabular-nums">
                      {t.tasks.todo} / {t.tasks.doing} / {t.tasks.done}
                    </td>
                    <td className="py-1 pr-3">
                      {t.devlogs}
                      {t.lastDevlogAt ? <span className="text-xs text-zinc-500"> (son: {formatDateTime(t.lastDevlogAt)})</span> : ""}
                    </td>
                    <td className="py-1 pr-3">{t.githubUrl ? "Var" : "—"}</td>
                    <td className="py-1 pr-3">{t.openTickets || "—"}</td>
                    <td className="py-1 pr-3">
                      {t.game && t.game.versions > 0 ? (
                        `${GAME_STATUS_LABELS[t.game.status]} · ${t.game.versions} sürüm`
                      ) : (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800 font-bold">Teslim yok</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Link href={`/etkinlik/${slug}/destek`} className="text-sm underline">
          Destek taleplerine git →
        </Link>
      </Section>
    </div>
  );
}
