import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { canSystem } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { Loading, NoAccess, Section } from "../etkinlikler/ui";
import { addDepartmentAction, addFacultyAction, setDepartmentActiveAction } from "./actions";

export const metadata: Metadata = { title: "Fakülte ve bölümler" };

export default function CatalogPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 sm:px-6 py-10">
      <Link href="/panel" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
        ← Panel
      </Link>
      <h1 className="font-display text-2xl sm:text-3xl">Fakülte ve bölümler</h1>
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  if (!canSystem({ userId: user.id, isSystemAdmin: user.isSystemAdmin }, "system.catalog.manage")) return <NoAccess />;

  const faculties = await prisma.faculty.findMany({
    orderBy: { name: "asc" },
    include: { departments: { orderBy: { name: "asc" } } },
  });

  return (
    <>
      <Section title="Liste" description="Başvuru formundaki fakülte/bölüm seçenekleri buradan gelir. Kaldırılan bölüm eski başvurularda görünmeye devam eder.">
        <div className="flex flex-col gap-4">
          {faculties.map((f) => (
            <div key={f.id}>
              <p className="font-medium">{f.name}</p>
              <ul className="gj-kart mt-1 divide-y divide-[var(--oda-kenar)] overflow-hidden">
                {f.departments.map((d) => (
                  <li key={d.id} className={`flex items-center justify-between gap-3 px-3 py-2 text-sm ${d.isActive ? "" : "opacity-60"}`}>
                    {d.name}
                    <ActionForm action={setDepartmentActiveAction.bind(null, d.id, !d.isActive)} className="flex">
                      {d.isActive ? (
                        <SubmitButton variant="danger" pendingText="…" confirm={`"${d.name}" bölümü başvuru formundaki seçeneklerden kaldırılır; eski başvurularda görünmeye devam eder.`}>
                          Listeden kaldır
                        </SubmitButton>
                      ) : (
                        <SubmitButton variant="secondary" pendingText="…">
                          Geri ekle
                        </SubmitButton>
                      )}
                    </ActionForm>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Bölüm ekle">
        <ActionForm action={addDepartmentAction} resetOnSuccess>
          <Select name="facultyId" label="Fakülte" options={faculties.map((f) => ({ value: f.id, label: f.name }))} />
          <Field name="name" label="Bölüm adı" />
          <SubmitButton pendingText="Ekleniyor…">Bölümü ekle</SubmitButton>
        </ActionForm>
      </Section>

      <Section title="Fakülte / yüksekokul ekle">
        <ActionForm action={addFacultyAction} resetOnSuccess>
          <Field name="name" label="Fakülte ya da yüksekokul adı" />
          <SubmitButton pendingText="Ekleniyor…">Fakülteyi ekle</SubmitButton>
        </ActionForm>
      </Section>
    </>
  );
}
