import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { requireUser } from "@/lib/auth/server";
import { formatDate } from "@/lib/datetime";
import { loadProfile } from "@/modules/accounts/profile";
import { updateProfileAction } from "./actions";

export const metadata: Metadata = { title: "Profilim" };

export default function ProfilePage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Link href="/panel" className="text-sm text-zinc-500 hover:underline">
        ← Panel
      </Link>
      <h1 className="text-2xl font-semibold">Profilim</h1>
      <Suspense fallback={<p className="text-zinc-500">Yükleniyor…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  const profile = await loadProfile(user.id);
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid gap-3 rounded-xl border border-zinc-200 bg-white/70 p-4 text-sm sm:grid-cols-2 dark:border-white/10 dark:bg-white/5">
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">E-posta</dt>
          <dd className="font-medium break-all">{profile.email}</dd>
          <dd className="text-xs text-zinc-500 dark:text-zinc-400">
            {profile.emailVerifiedAt ? "Doğrulandı" : "Doğrulanmadı"} · Değiştirmek için organizatöre başvurun.
          </dd>
        </div>
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Üyelik</dt>
          <dd className="font-medium">{formatDate(profile.createdAt)}</dd>
        </div>
      </dl>

      <ActionForm action={updateProfileAction}>
        <Field name="name" label="Ad soyad" autoComplete="name" defaultValue={profile.name} />
        <Field
          name="phone"
          label="Telefon"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          required={false}
          defaultValue={profile.phone ?? ""}
          hint="Etkinlik günü size ulaşmak için; yalnızca organizatörler görür."
        />
        <Field
          name="studentNumber"
          label="Öğrenci numarası"
          inputMode="numeric"
          required={false}
          defaultValue={profile.studentNumber ?? ""}
          hint="Öğrenciyseniz doldurun; yoklama ve sertifikada kullanılır."
        />
        <SubmitButton>Kaydet</SubmitButton>
      </ActionForm>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Şifrenizi değiştirmek için{" "}
        <Link href="/sifre-degistir" className="font-medium underline">
          şifre değiştirme sayfasına
        </Link>{" "}
        gidin.
      </p>
    </div>
  );
}
