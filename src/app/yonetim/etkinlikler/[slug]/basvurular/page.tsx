import Link from "next/link";
import { Suspense } from "react";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { loadEvaluation, refreshGithubAfterResponse } from "@/modules/applications/evaluation";
import { CATEGORY_LABELS } from "@/modules/applications/labels";
import { loadManagedEvent } from "@/modules/events/guard";
import { Loading, NoAccess, Section } from "../../ui";

const PAGE_SIZE = 20;

export default function ApplicationsPage({ params, searchParams }: PageProps<"/yonetim/etkinlikler/[slug]/basvurular">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { event, actor, canDo } = await loadManagedEvent(slug);
  if (!canDo("applications.view")) return <NoAccess />;

  const { rows, usernames } = await loadEvaluation(event.id);
  // GitHub özetleri sayfayı bekletmeden arka planda tazelenir.
  refreshGithubAfterResponse(usernames, event.id);

  const f = {
    kategori: one(query.kategori),
    durum: one(query.durum),
    fakulte: one(query.fakulte),
    bolum: one(query.bolum),
    sinif: one(query.sinif),
    minGpa: one(query.minGpa),
    q: one(query.q).toLocaleLowerCase("tr-TR"),
  };
  const page = Math.max(1, Number(one(query.sayfa)) || 1);

  const filtered = rows
    .filter((r) => !f.kategori || r.application.category === f.kategori)
    .filter((r) => !f.durum || r.application.status === f.durum)
    .filter((r) => !f.fakulte || r.application.facultyId === f.fakulte)
    .filter((r) => !f.bolum || r.application.departmentId === f.bolum)
    .filter((r) => !f.sinif || r.application.grade === Number(f.sinif))
    .filter((r) => !f.minGpa || Number(r.application.gpa) >= Number(f.minGpa.replace(",", ".")))
    .filter(
      (r) =>
        !f.q ||
        r.application.fullName.toLocaleLowerCase("tr-TR").includes(f.q) ||
        r.application.studentNumber.includes(f.q),
    )
    .sort((a, b) => b.score.total - a.score.total);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const faculties = [...new Map(rows.map((r) => [r.application.facultyId, r.application.faculty.name])).entries()];
  const departments = [...new Map(rows.map((r) => [r.application.departmentId, r.application.department.name])).entries()];

  const pageHref = (p: number) => {
    const sp = new URLSearchParams(Object.entries({ ...f, sayfa: String(p) }).filter(([, v]) => v) as [string, string][]);
    return `?${sp.toString()}`;
  };
  const selectClass = "gj-girdi text-sm";

  return (
    <Section title={`Başvurular (${filtered.length}/${rows.length})`} description="Puanlar her organizatörün bağımsız puanının ortalaması ve bonuslardır.">
      <form className="flex flex-wrap items-end gap-2 text-sm" method="get">
        <input name="q" defaultValue={one(query.q)} placeholder="Ad ya da öğrenci no" className={selectClass} aria-label="Ara" />
        <select name="kategori" defaultValue={f.kategori} className={selectClass} aria-label="Kategori">
          <option value="">Tüm kategoriler</option>
          {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <select name="durum" defaultValue={f.durum} className={selectClass} aria-label="Durum">
          <option value="">Tüm durumlar</option>
          {Object.entries(APPLICATION_STATUS_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <select name="fakulte" defaultValue={f.fakulte} className={selectClass} aria-label="Fakülte">
          <option value="">Tüm fakülteler</option>
          {faculties.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <select name="bolum" defaultValue={f.bolum} className={selectClass} aria-label="Bölüm">
          <option value="">Tüm bölümler</option>
          {departments.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <select name="sinif" defaultValue={f.sinif} className={selectClass} aria-label="Sınıf">
          <option value="">Tüm sınıflar</option>
          {[1, 2, 3, 4, 5, 6].map((g) => (
            <option key={g} value={g}>{g}. sınıf</option>
          ))}
        </select>
        <input name="minGpa" defaultValue={f.minGpa} placeholder="En az ortalama" className={`${selectClass} w-32`} aria-label="En az not ortalaması" />
        <button type="submit" className="gj-dugme text-sm">
          Filtrele
        </button>
        <a href={`/yonetim/etkinlikler/${slug}/basvurular/disa-aktar`} className="ml-auto text-sm font-medium underline">
          CSV indir
        </a>
      </form>

      <div className="overflow-x-auto" tabIndex={0}>
        <table className="w-full text-left text-sm">
          <thead className="border-b text-xs text-zinc-500 border-[var(--oda-kenar)]">
            <tr>
              <th className="py-2 pr-3">Ad</th>
              <th className="py-2 pr-3">Kategori</th>
              <th className="py-2 pr-3">Bölüm / sınıf</th>
              <th className="py-2 pr-3">Ort.</th>
              <th className="py-2 pr-3">Puan</th>
              <th className="py-2 pr-3">Puanlayan</th>
              <th className="py-2 pr-3">Durum</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--oda-kenar)]">
            {visible.map((r) => {
              const mine = r.application.reviews.some((rv) => rv.reviewerId === actor.userId);
              return (
                <tr key={r.application.id}>
                  <td className="py-2 pr-3">
                    <Link href={`/yonetim/etkinlikler/${slug}/basvurular/${r.application.id}`} className="font-medium hover:underline">
                      {r.application.fullName}
                    </Link>
                    <div className="flex flex-wrap gap-1 text-xs">
                      {r.score.needsDiscussion && <span className="rounded-full bg-red-100 px-1 text-red-800">tartışılacak</span>}
                      {r.previouslyRejected && <span className="rounded-full bg-sky-100 px-1 text-sky-900">önceki ret</span>}
                      {r.score.githubPending && <span className="rounded-full bg-zinc-100 px-1 text-zinc-700">GitHub bekliyor</span>}
                      {r.application.studentVerifiedAt && <span className="rounded-full bg-emerald-100 px-1 text-emerald-900">öğrenci onaylı</span>}
                      {r.studentCheckPending && (
                        <span className="rounded-full bg-amber-100 px-1 text-amber-950">kişisel e-posta · öğrencilik doğrulanmadı</span>
                      )}
                    </div>
                  </td>
                  <td className="py-2 pr-3">{CATEGORY_LABELS[r.application.category]}</td>
                  <td className="py-2 pr-3">
                    {r.application.department.name} · {r.application.grade}. sınıf
                  </td>
                  <td className="py-2 pr-3">{Number(r.application.gpa).toFixed(2)}</td>
                  <td className="py-2 pr-3 font-medium tabular-nums">
                    {r.score.reviewCount > 0 ? r.score.total.toFixed(1) : "—"}
                    {r.score.bonus > 0 && <span className="text-xs text-zinc-500"> (+{r.score.bonus})</span>}
                  </td>
                  <td className="py-2 pr-3">
                    {r.score.reviewCount} {mine ? "· siz" : ""}
                  </td>
                  <td className="py-2 pr-3">{APPLICATION_STATUS_LABELS[r.application.status]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length === 0 && <p className="py-4 text-sm text-zinc-500">Bu filtrelere uyan başvuru yok.</p>}
      </div>

      {pageCount > 1 && (
        <nav className="flex items-center gap-3 text-sm" aria-label="Sayfalar">
          {page > 1 && <Link href={pageHref(page - 1)}>← Önceki</Link>}
          <span>
            Sayfa {page} / {pageCount}
          </span>
          {page < pageCount && <Link href={pageHref(page + 1)}>Sonraki →</Link>}
        </nav>
      )}
    </Section>
  );
}
