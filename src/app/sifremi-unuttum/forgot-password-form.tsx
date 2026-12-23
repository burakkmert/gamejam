"use client";

import { useActionState } from "react";
import { Field, FormAlert, SubmitButton, type FormState } from "@/components/form";
import { forgotPasswordAction } from "./actions";

const initialState: FormState = {};

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState(forgotPasswordAction, initialState);

  if (state.done) return <FormAlert tone="success" message={state.message} />;

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <FormAlert message={state.message} />
      <Field name="email" label="E-posta" type="email" autoComplete="email" errors={state.fieldErrors?.email} />
      <SubmitButton pendingText="Gönderiliyor…">Sıfırlama bağlantısı gönder</SubmitButton>
    </form>
  );
}
