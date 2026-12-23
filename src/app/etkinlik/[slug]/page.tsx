// Etkinliğin herkese açık ana sayfası. Görünüm etkinliğin aktif temasından gelir.
// ?onizleme=1 ile, tema düzenleme yetkisi olan kişi yayınlanmamış taslak temayı görür.

import { notFound } from "next/navigation";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { getCurrentSession } from "@/lib/auth/server";
import { can } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { ROLE_LABELS } from "@/modules/events/labels";
import { currentPhase, nextPhaseStart, PHASE_LABELS, PHASE_ORDER } from "@/modules/events/phases";
import { getEventBySlug, getEventPageData } from "@/modules/events/queries";
import {
  fontStack,
  parseHomeLayout,
  readableTextOn,
  type HomeBlock,
} from "@/modules/events/theme";
import { fileUrl } from "@/lib/storage/files";
import Link from "next/link";
import { Countdown } from "./countdown";

export default function PublicEventPage({ params, searchParams }: PageProps<"/etkinlik/[slug]">) {
  return (
    <Suspense fallback={<p className="p-10 text-sm text-zinc-500">Yükleniyor…</p>}>
      <EventHome params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** Ön izleme isteyen kişi bu etkinliğin temasını düzenleyebiliyor mu? */
async function canPreview(eventId: string): Promise<boolean> {
  if (!(await getCurrentSession())) return false;
  try {
    return can(await getEventActor(eventId), "event.theme.edit");
  } catch {
    return false;
  }
}

async function EventHome({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const event = await getEventBySlug(slug);
  if (!event) notFound();

  const preview = query.onizleme === "1" && (await canPreview(event.id));
  // Taslak etkinlik ziyaretçiye hiç gösterilmez.
  if (event.status === "DRAFT" && !preview) notFound();

  const theme = preview
    ? await prisma.eventTheme.findFirst({ where: { eventId: event.id }, orderBy: { version: "desc" } })
    : event.activeThemeId
      ? await prisma.eventTheme.findUnique({ where: { id: event.activeThemeId } })
      : null;

  const { phases, sponsors, faqs, people } = await getEventPageData(event.id);
  const now = new Date();
  const layout = parseHomeLayout(theme?.homeLayout);
  const primary = theme?.primaryColor ?? "#18181B";
  const secondary = theme?.secondaryColor ?? "#F4F4F5";

  const style = {
    "--primary": primary,
    "--secondary": secondary,
    "--on-primary": readableTextOn(primary),
    "--on-secondary": readableTextOn(secondary),
    "--font-heading": fontStack(theme?.fontFamily ?? "Inter"),
  } as CSSProperties;

  const active = currentPhase(phases, now);
  const next = nextPhaseStart(phases, now);
  const organizers = people.filter((p) => p.role === "ORGANIZER");
  const trainers = people.filter((p) => p.role === "INSTRUCTOR" || p.role === "ASSISTANT_INSTRUCTOR");

  const blocks: Record<HomeBlock, ReactNode> = {
    hero: (
      <section
        className="rounded-xl bg-[var(--primary)] bg-cover bg-center px-6 py-12 text-[var(--on-primary)]"
        style={
          theme?.coverFileId
            ? { backgroundImage: `linear-gradient(rgba(0,0,0,.55), rgba(0,0,0,.55)), url(${fileUrl(theme.coverFileId)})` }
            : undefined
        }
      >
        {theme?.logoFileId && (
          // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
          <img src={fileUrl(theme.logoFileId)} alt={`${event.name} logosu`} className="mb-4 h-16 w-auto" />
        )}
        <p className="text-sm opacity-90">
          {event.year}
          {event.location ? ` · ${event.location}` : ""}
        </p>
        <h1 className="mt-1 text-4xl font-bold" style={{ fontFamily: "var(--font-heading)" }}>
          {event.name}
        </h1>
        {event.description && <p className="mt-4 max-w-prose whitespace-pre-line opacity-95">{event.description}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {active && (
            <span className="inline-block rounded-md bg-[var(--secondary)] px-3 py-1 text-sm font-medium text-[var(--on-secondary)]">
              Şu an: {PHASE_LABELS[active]}
            </span>
          )}
          {active === "APPLICATION" && event.status === "PUBLISHED" && (
            <Link
              href={`/etkinlik/${event.slug}/basvuru`}
              className="rounded-md bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-100"
            >
              Başvur →
            </Link>
          )}
        </div>
      </section>
    ),
    countdown: next ? (
      <section className="flex flex-col gap-3 rounded-xl bg-[var(--secondary)] px-6 py-6 text-[var(--on-secondary)]">
        <h2 className="text-lg font-semibold" style={{ fontFamily: "var(--font-heading)" }}>
          {PHASE_LABELS[next.type]} başlıyor: {formatDateTime(next.at)}
        </h2>
        <Countdown target={next.at.toISOString()} initialRemainingMs={next.at.getTime() - now.getTime()} />
      </section>
    ) : null,
    about: event.rules ? (
      <Block title="Etkinlik hakkında ve kurallar">
        <p className="whitespace-pre-line text-zinc-700 dark:text-zinc-300">{event.rules}</p>
        {event.contactEmail && (
          <p className="mt-3 text-sm">
            İletişim:{" "}
            <a href={`mailto:${event.contactEmail}`} className="font-medium underline">
              {event.contactEmail}
            </a>
          </p>
        )}
      </Block>
    ) : null,
    timeline:
      phases.length > 0 ? (
        <Block title="Takvim">
          <ol className="grid gap-3 sm:grid-cols-2">
            {PHASE_ORDER.map((type) => {
              const phase = phases.find((p) => p.type === type);
              if (!phase) return null;
              const isActive = active === type;
              return (
                <li
                  key={type}
                  className={`rounded-md border px-4 py-3 ${isActive ? "border-[var(--primary)] border-2" : "border-zinc-200 dark:border-zinc-800"}`}
                >
                  <p className="font-medium">{PHASE_LABELS[type]}</p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {formatDate(phase.startsAt)} – {formatDate(phase.endsAt)}
                  </p>
                </li>
              );
            })}
          </ol>
        </Block>
      ) : null,
    organizers:
      organizers.length > 0 ? (
        <Block title="Organizatörler">
          <PeopleList people={organizers.map((p) => ({ id: p.user.id + p.role, name: p.user.name }))} />
        </Block>
      ) : null,
    trainers:
      trainers.length > 0 ? (
        <Block title="Eğitmenler">
          <PeopleList
            people={trainers.map((p) => ({ id: p.user.id + p.role, name: p.user.name, note: ROLE_LABELS[p.role] }))}
          />
        </Block>
      ) : null,
    sponsors:
      sponsors.length > 0 ? (
        <Block title="Sponsorlar">
          <ul className="flex flex-wrap gap-3">
            {sponsors.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-md border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                {s.logoFileId && (
                  // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
                  <img src={fileUrl(s.logoFileId)} alt="" className="h-10 w-auto max-w-28 rounded bg-white object-contain p-1" />
                )}
                <div>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="font-medium underline">
                    {s.name}
                  </a>
                ) : (
                  <span className="font-medium">{s.name}</span>
                )}
                {s.tier && <p className="text-xs text-zinc-500">{s.tier}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Block>
      ) : null,
    faq:
      faqs.length > 0 ? (
        <Block title="Sık sorulan sorular">
          <div className="flex flex-col gap-2">
            {faqs.map((f) => (
              <details key={f.id} className="rounded-md border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <summary className="cursor-pointer font-medium">{f.question}</summary>
                <p className="mt-2 whitespace-pre-line text-zinc-700 dark:text-zinc-300">{f.answer}</p>
              </details>
            ))}
          </div>
        </Block>
      ) : null,
  };

  const pageStyle = theme?.backgroundFileId
    ? { ...style, backgroundImage: `url(${fileUrl(theme.backgroundFileId)})`, backgroundSize: "cover", backgroundAttachment: "fixed" }
    : style;

  return (
    <main style={pageStyle} className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
      {preview && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Ön izleme: bu görünüm{event.status === "DRAFT" ? " ve etkinlik" : ""} henüz ziyaretçilere açık değil.
        </p>
      )}
      {event.status === "ARCHIVED" && (
        <p className="rounded-md border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          Bu etkinlik tamamlandı ve arşivlendi.
        </p>
      )}
      {layout.map((id) =>
        // Bölge kimliği ana sayfadaki "Takvim" bağlantısının (#timeline) kaydırma hedefidir.
        blocks[id] ? (
          <div key={id} id={id} className="scroll-mt-20">
            {blocks[id]}
          </div>
        ) : null,
      )}
    </main>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold" style={{ fontFamily: "var(--font-heading)" }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function PeopleList({ people }: { people: { id: string; name: string; note?: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-3">
      {people.map((p) => (
        <li key={p.id} className="rounded-md border border-zinc-200 px-4 py-2 dark:border-zinc-800">
          <p className="font-medium">{p.name}</p>
          {p.note && <p className="text-xs text-zinc-500">{p.note}</p>}
        </li>
      ))}
    </ul>
  );
}
