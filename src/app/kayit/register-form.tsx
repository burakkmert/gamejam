"use client";

// Kayıt formu: önce kim olarak kayıt olunduğu seçilir. Seçim React durumunda tutulur; böylece sunucudan
// hata dönüp form sıfırlansa da seçilen yol ve ona ait alanlar kaybolmaz.

import { useState } from "react";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { registerAction } from "./actions";

type Kind = "student" | "staff";
type Option = { value: string; label: string };

export function RegisterForm({
  kinds,
  roles,
  events,
  passwordHint,
}: {
  kinds: Record<Kind, string>;
  roles: Option[];
  events: Option[];
  passwordHint: string;
}) {
  const [kind, setKind] = useState<Kind>("student");
  const staff = kind === "staff";
  return (
    <ActionForm action={registerAction}>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-bold">Kim olarak kayıt oluyorsunuz?</legend>
        {(Object.keys(kinds) as Kind[]).map((k) => (
          <label key={k} className="gj-kart flex cursor-pointer items-center gap-3 px-4 py-3 text-sm font-bold has-[:checked]:border-[var(--oda-mor)]">
            <input
              type="radio"
              name="kind"
              value={k}
              checked={kind === k}
              onChange={() => setKind(k)}
              className="h-5 w-5 accent-[var(--oda-mor)]"
            />
            {kinds[k]}
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {staff
          ? "Her geçerli e-posta adresiyle kayıt olabilirsiniz. Hesabınız hemen açılır; istediğiniz rol, e-postanızı doğruladıktan sonra organizasyon ekibi onaylayınca verilir."
          : "Üniversite öğrenci e-posta adresinizle kayıt olun. Adresinize bir doğrulama bağlantısı gönderilir."}
      </p>
      <Field name="name" label="Ad soyad" autoComplete="name" />
      <Field name="email" label={staff ? "E-posta" : "Öğrenci e-postası"} type="email" autoComplete="email" />
      {staff && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Select name="role" label="İstediğiniz rol" options={[{ value: "", label: "Rol seçin" }, ...roles]} />
          <Select
            name="eventId"
            label="Etkinlik"
            options={[{ value: "", label: events.length ? "Etkinlik seçin" : "Yayında etkinlik yok" }, ...events]}
          />
        </div>
      )}
      <Field name="newPassword" label="Şifre" type="password" autoComplete="new-password" hint={passwordHint} />
      <Field name="confirmPassword" label="Şifre (tekrar)" type="password" autoComplete="new-password" />
      <SubmitButton pendingText="Hesap açılıyor…">{staff ? "Kayıt ol ve onaya gönder" : "Kayıt ol"}</SubmitButton>
    </ActionForm>
  );
}
