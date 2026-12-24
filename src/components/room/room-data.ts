// Oda sahnesinin verisi (sunucu). Mevcut okuma fonksiyonları ve görünürlük kuralları kullanılır;
// burada yeni bir kural yazılmaz, yalnızca sonuçlar sahnenin okuyacağı sade nesneye çevrilir.
// Çağıran, önce connection() ile isteği dinamik hale getirmelidir.

import { getCurrentSession } from "@/lib/auth/server";
import { can } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { fileUrl } from "@/lib/storage/files";
import { archiveShelfTotals, latestWinners } from "@/modules/archive/queries";
import { countdownTarget, phaseStatusText } from "@/modules/events/featured";
import { currentPhase, PHASE_LABELS, PHASE_ORDER } from "@/modules/events/phases";
import { getFeaturedEvent } from "@/modules/events/queries";
import { listPublishedGames } from "@/modules/games/service";
import { listPosts, mediaViewer } from "@/modules/gallery/service";
import { areResultsVisible } from "@/modules/jury/rules";
import { computeResults, resultsAt } from "@/modules/jury/service";
import { listSessions } from "@/modules/trainings/service";
import { studioZones, type FeaturedRef } from "@/components/site-links";
import { getRoleView } from "@/modules/accounts/role-view";
import type { RoomData, RoomPhase } from "./types";

/** Yalnızca geliştirme ortamında aşamaları denemek için: ?sahne=jam ya da ?sahne=sonuc. */
export type PhasePreview = "jam" | "sonuc" | null;

const CASSETTES = 6;
const PHOTOS = 6;
const JAM_PREVIEW_MS = 48 * 3600 * 1000;

export async function loadRoomData(preview: PhasePreview = null): Promise<RoomData> {
  const featured = await getFeaturedEvent();
  const now = new Date();
  const realPhase: RoomPhase = featured ? currentPhase(featured.phases, now) : null;
  const phase: RoomPhase = featured && preview ? (preview === "jam" ? "COMPETITION" : "RESULTS") : realPhase;
  const ref: FeaturedRef | null = featured ? { slug: featured.slug, openPhase: phase, timelineVisible: featured.timelineVisible } : null;
  const view = await getRoleView();
  // Görevlide masa (desks) rolünün ana işine gider; ziyaretçi ve öğrencide bugünkü gibi.
  const staffJob = view.studentNav ? null : view.primary;
  const zones = studioZones(ref, staffJob);

  const session = await getCurrentSession();
  const panelZone = zones.find((z) => z.id === "desks")?.href === "/panel";
  const account = !session
    ? { href: "/giris", label: "Oyuncu Girişi" }
    : panelZone
      ? { href: "/belgelerim", label: "Belgelerim" }
      : { href: "/panel", label: view.panelTitle ?? "Panel" };

  const target = featured ? countdownTarget(featured.phases, now) : null;
  const countdown =
    preview === "jam"
      ? { label: "Jam bitiyor", target: new Date(now.getTime() + JAM_PREVIEW_MS).toISOString(), remainingMs: JAM_PREVIEW_MS }
      : target && !preview
        ? { label: target.label, target: target.at.toISOString(), remainingMs: target.at.getTime() - now.getTime() }
        : null;

  const [published, shelf, awards, photos, nextTraining] = await Promise.all([
    listPublishedGames(),
    archiveShelfTotals(),
    loadAwards(featured, phase, now),
    featured ? loadPhotos(featured.id) : Promise.resolve([]),
    featured && session ? loadNextTraining(featured.id, now) : Promise.resolve(null),
  ]);

  return {
    phase,
    staffDesk: staffJob !== null,
    event: featured
      ? {
          name: featured.name,
          year: featured.year,
          status: phaseStatusText(featured.phases, now),
          quota: featured.settings ? featured.settings.programmerQuota + featured.settings.designerQuota : null,
        }
      : null,
    countdown,
    zones,
    account,
    games: published.slice(0, CASSETTES).map((g) => ({
      slug: g.slug,
      title: g.title,
      team: g.team.name,
      note: `${g.event.name}`,
      cover: g.coverFileId ? fileUrl(g.coverFileId) : null,
    })),
    gamesTotal: published.length,
    shelf,
    awards,
    photos,
    // Takvim, organizatörün etkinlik sayfasında gösterdiği kadarıyla gösterilir.
    phases:
      featured && featured.timelineVisible
        ? PHASE_ORDER.flatMap((type) => {
            const p = featured.phases.find((x) => x.type === type);
            return p
              ? [
                  {
                    label: PHASE_LABELS[type],
                    when: `${formatDate(p.startsAt)} – ${formatDate(p.endsAt)}`,
                    open: realPhase === type,
                    done: p.endsAt < now,
                  },
                ]
              : [];
          })
        : [],
    nextTraining,
  };
}

type Featured = NonNullable<Awaited<ReturnType<typeof getFeaturedEvent>>>;

/**
 * Kupa dolabı. Bu etkinliğin kazananları yalnızca sonuç sayfasının görünürlük kuralı izin verince
 * (açıklanma zamanı geldiyse) yazılır; önizleme hakkı burada kullanılmaz. Yoksa son arşivlenen jamin ödülleri.
 */
async function loadAwards(featured: Featured | null, phase: RoomPhase, now: Date): Promise<RoomData["awards"]> {
  if (featured && phase === "RESULTS") {
    const announceAt = await resultsAt(featured.id);
    if (areResultsVisible(announceAt, now, false)) {
      const { winners, slugOf } = await computeResults(featured.id);
      const items = winners.flatMap(({ award, winner }) =>
        winner ? [{ award: award.name, title: winner.title, team: winner.teamName, slug: slugOf.get(winner.gameId) ?? null }] : [],
      );
      if (items.length > 0) return { title: featured.name, current: true, items };
    }
  }
  const last = await latestWinners();
  if (!last) return null;
  return {
    title: last.name,
    current: false,
    items: last.awardCategories.flatMap((a) => (a.game ? [{ award: a.name, title: a.game.title, team: a.game.team.name, slug: a.game.slug }] : [])),
  };
}

/** Anı duvarı: galerinin kendi görünürlük kuralıyla (ziyaretçi yalnızca herkese açık olanı görür). */
async function loadPhotos(eventId: string): Promise<RoomData["photos"]> {
  const viewer = await mediaViewer(eventId);
  const { posts } = await listPosts(eventId, viewer, { page: 1 });
  return posts
    .filter((p) => p.kind === "IMAGE")
    .slice(0, PHOTOS)
    .map((p) => ({ id: p.id, src: `/api/galeri/${p.id}/kucuk`, alt: p.caption || `${p.author.name} paylaşımı` }));
}

/** Eğitim programı yalnızca etkinlik üyelerine açıktır; yetkisi olmayana sıradaki eğitim gösterilmez. */
async function loadNextTraining(eventId: string, now: Date): Promise<RoomData["nextTraining"]> {
  try {
    const actor = await getEventActor(eventId);
    if (!can(actor, "trainings.view")) return null;
  } catch {
    return null;
  }
  const next = (await listSessions(eventId)).find((s) => s.startsAt > now);
  return next ? { title: next.title, when: formatDateTime(next.startsAt) } : null;
}
