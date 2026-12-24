import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { RoomPageHead } from "@/components/room/page-head";
import { requireUser } from "@/lib/auth/server";
import { formatDate } from "@/lib/datetime";
import { loadProfile } from "@/modules/accounts/profile";
import { roleViewFor } from "@/modules/accounts/role-view";
import { updateProfileAction } from "./actions";

export const metadata: Metadata = { title: "Profilim" };

export default function ProfilePage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-zinc-500">Yükleniyor…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  const [profile, view] = await Promise.all([loadProfile(user.id), roleViewFor(user.id, user.isSystemAdmin)]);
  const panelName = view.panelTitle ?? "Panel";
  return (
    <div className="flex flex-col gap-6">
      <RoomPageHead zone="desks" name={panelName} title="Profilim">
        <Link href="/panel" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← {panelName}
        </Link>
      </RoomPageHead>
      <dl className="gj-kart grid gap-3 p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">E-posta</dt>
          <dd className="font-medium break-all">{profile.email}</dd>
          <dd className="text-xs text-zinc-500 dark:text-zinc-400">
            {profile.emailVerifiedAt ? "Doğrulandı" : "Doğrulanmadı"}
            {!view.isSystemAdmin && " · Değiştirmek için organizatöre başvurun."}
          </dd>
        </div>
        {profile.schoolEmail && (
          <div className="sm:col-span-2">
            <dt className="text-zinc-500 dark:text-zinc-400">Okul e-postası (beyan)</dt>
            <dd className="font-medium break-all">{profile.schoolEmail}</dd>
            <dd className="text-xs text-zinc-500 dark:text-zinc-400">
              Doğrulanmadı. Kişisel e-postayla devam ediyorsunuz; öğrenciliğiniz başvurunuzdaki transkripti organizasyon ekibi inceleyince
              doğrulanır. Öğrenci no: {profile.claimedStudentNumber ?? "—"} (doğrulanmadı).
            </dd>
          </div>
        )}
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
        {view.isStudent && !profile.schoolEmail && (
          <Field
            name="studentNumber"
            label="Öğrenci numarası"
            inputMode="numeric"
            required={false}
            defaultValue={profile.studentNumber ?? ""}
            hint="Yoklama ve sertifikada kullanılır."
          />
        )}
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
