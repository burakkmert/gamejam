import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { getRoleView } from "@/modules/accounts/role-view";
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
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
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
  const view = await getRoleView();

  const { types, deadline, mine, editable, progress } = await loadMyCreativeInputs(actor);
  const valueOf = (typeId: string, position: number) => mine.find((i) => i.typeId === typeId && i.position === position)?.value ?? "";

  return (
    <>
      <RoomPageHead zone="desks" name={view.panelTitle ?? undefined} title="Yaratıcı girdiler" lead={`${event.name}: jamde takımına ilham olacak kavram, renk ve cümleler.`}>
        <Link href="/panel" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← Panel
        </Link>
      </RoomPageHead>

      <div className="gj-kart px-5 py-4 text-sm">
        <p>
          Bu girdiler oyun jamde takımınıza ilham olacak. <strong>Kimse sizin girdinizi göremez</strong>; takımlar kurulduktan
          sonra yalnızca takım arkadaşlarınız görür. Organizatör de yalnızca kaç girdinin eksik olduğunu görür.
        </p>
        <p className="mt-3">
          <span className="gj-cip tabular-nums">
            {progress.filled}/{progress.required} girdi tamam
          </span>
          {deadline ? ` Son düzenleme: ${formatDateTime(deadline)}.` : ""}
        </p>
      </div>

      {!editable && (
        <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          Süre doldu; girdiler artık değiştirilemez.
        </p>
      )}

      <ActionForm action={saveCreativeAction.bind(null, event.id)} className="gj-kart flex flex-col gap-6 p-5">
        {types.filter((t) => t.count > 0).map((type) => (
          <fieldset key={type.id} className="flex flex-col gap-3" disabled={!editable}>
            <legend className="mb-1 text-lg font-extrabold">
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
