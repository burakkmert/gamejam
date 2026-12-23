"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormAlert, SubmitButton, type FormState } from "@/components/form";
import { PASSWORD_HINT } from "@/modules/auth/password.schema";
import { resetPasswordAction } from "./actions";

const initialState: FormState = {};

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(resetPasswordAction, initialState);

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
        label="Yeni şifre"
        type="password"
        autoComplete="new-password"
        hint={PASSWORD_HINT}
        errors={state.fieldErrors?.newPassword}
      />
      <Field
        name="confirmPassword"
        label="Yeni şifre (tekrar)"
        type="password"
        autoComplete="new-password"
        errors={state.fieldErrors?.confirmPassword}
      />
      <SubmitButton pendingText="Kaydediliyor…">Yeni şifreyi kaydet</SubmitButton>
    </form>
  );
}
