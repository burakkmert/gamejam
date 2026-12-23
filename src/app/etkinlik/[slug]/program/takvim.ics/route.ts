// Eğitim programının iCalendar dosyası: telefon ve bilgisayar takvimine (Google, Apple, Outlook) eklenir.
// Programı görme izni olan etkinlik üyelerine açıktır; dosya kişisel veri içermez (eğitmen adları hariç).

import { appUrl } from "@/lib/app-url";
import { toIcs } from "@/modules/trainings/calendar";
import { loadEventMember } from "@/modules/trainings/guard";
import { listSessions } from "@/modules/trainings/service";

export async function GET(_request: Request, context: RouteContext<"/etkinlik/[slug]/program/takvim.ics">) {
  const { slug } = await context.params;
  const { event, allowed } = await loadEventMember(slug, "trainings.view");
  if (!allowed) return new Response("Bu programı görme yetkiniz yok.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const base = appUrl();
  const sessions = await listSessions(event.id);
  const body = toIcs({
    calendarName: `${event.name} · Eğitim programı`,
    host: new URL(base).hostname,
    now: new Date(),
    sessions: sessions.map((s) => ({
      id: s.id,
      title: s.title,
      description: [s.description, s.staff.length ? `Eğitmen: ${s.staff.map((x) => x.user.name).join(", ")}` : ""].filter(Boolean).join("\n"),
      location: s.location,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      updatedAt: s.updatedAt,
      url: `${base}/etkinlik/${slug}/program/${s.id}`,
    })),
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-egitim-programi.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
