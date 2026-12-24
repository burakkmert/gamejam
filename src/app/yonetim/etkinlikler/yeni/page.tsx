import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { canSystem } from "@/lib/authz/permissions";
import { listManagedEvents } from "@/modules/events/queries";
import { Loading, NoAccess, Section } from "../ui";
import { createEventAction } from "./actions";

export const metadata: Metadata = { title: "Yeni etkinlik" };

export default function NewEventPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 sm:px-6 py-10">
      <Link href="/yonetim/etkinlikler" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
        ← Etkinlikler
      </Link>
      <h1 className="font-display text-2xl sm:text-3xl">Yeni etkinlik</h1>
      <Suspense fallback={<Loading />}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  if (!canSystem({ userId: user.id, isSystemAdmin: user.isSystemAdmin }, "system.events.create")) {
    return <NoAccess />;
  }
  const events = await listManagedEvents(user);

  return (
    <Section
      title="Etkinlik bilgileri"
      description="Etkinlik taslak olarak oluşturulur. Ayarlar, takvim ve tema tamamlanınca yayınlanabilir."
    >
      <ActionForm action={createEventAction}>
        <Select
          name="copyFromId"
          label="Önceki etkinlikten kopyala"
          options={[
            { value: "", label: "Kopyalama, boş başla" },
            ...events.map((e) => ({ value: e.id, label: `${e.name} (${e.year})` })),
          ]}
          hint="Ayarlar, takvim (yıl farkı kadar kaydırılarak), tema, sponsorlar ve SSS kopyalanır. Başvurular, kullanıcılar ve puanlar kopyalanmaz."
        />
        <Field name="name" label="Etkinlik adı" />
        <Field name="year" label="Yıl" type="number" min={2000} max={2100} />
        <Field
          name="slug"
          label="Adres"
          required={false}
          hint="Boş bırakırsanız addan üretilir. Ör. kamp-2028-bahar → /etkinlik/kamp-2028-bahar"
        />
        <TextArea name="description" label="Açıklama" />
        <Field name="location" label="Konum" required={false} />
        <Field name="contactEmail" label="İletişim e-postası" type="email" required={false} />
        <SubmitButton pendingText="Oluşturuluyor…">Etkinliği oluştur</SubmitButton>
      </ActionForm>
    </Section>
  );
}
