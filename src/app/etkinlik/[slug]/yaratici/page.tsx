import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/datetime";
import { CREATIVE_KIND_LABELS, inputName } from "@/modules/creative/rules";
import { loadMyCreativeInputs } from "@/modules/creative/service";
import { loadEventMember } from "@/modules/trainings/guard";
import { saveCreativeAction } from "./actions";

export const metadata: Metadata = { title: "Yaratıcı girdiler" };

const HINTS = {
  CONCEPT: "Tek kelime ya da kısa ifade (en fazla 40 karakter).",
  COLOR: "#RRGGBB biçiminde, ör. #FF8800.",
  SENTENCE: "En fazla 200 karakter.",
} as const;

export default function CreativePage({ params }: PageProps<"/etkinlik/[slug]/yaratici">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await connection();
  const { event, actor, allowed } = await loadEventMember(slug, "creative.submit");
  if (!allowed) return <p className="text-sm">Yaratıcı girdileri yalnızca katılımcılar gönderebilir.</p>;

  const { types, deadline, mine, editable, progress } = await loadMyCreativeInputs(actor);
  const valueOf = (typeId: string, position: number) => mine.find((i) => i.typeId === typeId && i.position === position)?.value ?? "";

  return (
    <>
      <div>
        <Link href="/panel" className="text-sm text-zinc-500 hover:underline">
          ← Panel
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Yaratıcı girdiler</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{event.name}</p>
      </div>

      <div className="rounded-md border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
        <p>
          Bu girdiler oyun jamde takımınıza ilham olacak. <strong>Kimse sizin girdinizi göremez</strong>; takımlar kurulduktan
          sonra yalnızca takım arkadaşlarınız görür. Organizatör de yalnızca kaç girdinin eksik olduğunu görür.
        </p>
        <p className="mt-2">
          {progress.filled}/{progress.required} girdi tamam.
          {deadline ? ` Son düzenleme: ${formatDateTime(deadline)}.` : ""}
        </p>
      </div>

      {!editable && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Süre doldu; girdiler artık değiştirilemez.
        </p>
      )}

      <ActionForm action={saveCreativeAction.bind(null, event.id)}>
        {types.filter((t) => t.count > 0).map((type) => (
          <fieldset key={type.id} className="flex flex-col gap-3" disabled={!editable}>
            <legend className="mb-1 text-sm font-medium">
              {type.label} ({type.count})
            </legend>
            {Array.from({ length: type.count }, (_, i) => i + 1).map((position) =>
              <Field
                key={position}
                name={inputName(type.id, position)}
                label={`${CREATIVE_KIND_LABELS[type.kind]} ${position}`}
                defaultValue={valueOf(type.id, position)}
                hint={HINTS[type.kind]}
              />,
            )}
          </fieldset>
        ))}
        {editable && <SubmitButton pendingText="Kaydediliyor…">Kaydet</SubmitButton>}
      </ActionForm>
    </>
  );
}
