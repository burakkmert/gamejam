"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormAlert, SubmitButton, type FormState } from "@/components/form";
import { PASSWORD_HINT } from "@/modules/auth/password.schema";
import { acceptInviteAction } from "./actions";

const initialState: FormState = {};

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(acceptInviteAction, initialState);

  if (state.done) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="success" message={state.message} />
        <Link href="/giris" className="text-sm font-medium hover:underline">
          Giriş sayfasına git →
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <FormAlert message={state.message} />
      <input type="hidden" name="token" value={token} />
      <Field
        name="newPassword"
        label="Şifre"
        type="password"
        autoComplete="new-password"
        hint={PASSWORD_HINT}
        errors={state.fieldErrors?.newPassword}
      />
      <Field
        name="confirmPassword"
        label="Şifre (tekrar)"
        type="password"
        autoComplete="new-password"
        errors={state.fieldErrors?.confirmPassword}
      />
      <SubmitButton pendingText="Kaydediliyor…">Şifremi belirle</SubmitButton>
    </form>
  );
}
