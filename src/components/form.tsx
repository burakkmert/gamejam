"use client";

// Formlarda tekrar eden parçalar.
//
// <ActionForm> bir server action'ı çalıştırır; hata ve başarı mesajını kendisi gösterir,
// alan hatalarını içindeki <Field>, <TextArea>, <Select> bileşenlerine iletir.
// Böylece sunucu bileşeni olan sayfalar ayrı bir istemci dosyası yazmadan form kurabilir.

import { createContext, useActionState, useContext, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormAction, FormState } from "@/lib/form-state";

export type { FormState } from "@/lib/form-state";

const FieldErrorsContext = createContext<FormState["fieldErrors"]>(undefined);

const inputClass =
  "rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900 disabled:opacity-60";

export function FormAlert({ message, tone = "error" }: { message?: string; tone?: "error" | "success" }) {
  if (!message) return null;
  const styles =
    tone === "error"
      ? "border-red-300 bg-red-50 text-red-800"
      : "border-emerald-300 bg-emerald-50 text-emerald-900";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-md border px-3 py-2 text-sm ${styles}`}>
      {message}
    </p>
  );
}

export function ActionForm({
  action,
  children,
  className = "flex flex-col gap-4",
  resetOnSuccess = false,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  /** Başarılı gönderimden sonra alanları temizle (ör. listeye yeni kayıt eklerken). */
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className={className} noValidate>
      <FormAlert message={state.message} tone={state.done ? "success" : "error"} />
      <FieldErrorsContext.Provider value={state.fieldErrors}>
        {/* Başarıdan sonra key değişince form yeniden çizilir ve alanlar temizlenir. */}
        <div key={resetOnSuccess && state.done ? JSON.stringify(state) : "form"} className="contents">
          {children}
        </div>
      </FieldErrorsContext.Provider>
    </form>
  );
}

function useFieldErrors(name: string, explicit?: string[]) {
  const context = useContext(FieldErrorsContext);
  return explicit ?? context?.[name];
}

function FieldShell({
  name,
  label,
  hint,
  errors,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  errors?: string[];
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${name}-hint`} className="text-xs text-zinc-500">
          {hint}
        </p>
      )}
      {errors?.length ? (
        <p id={`${name}-error`} className="text-sm text-red-700">
          {errors[0]}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(name: string, hint?: string, errors?: string[]) {
  return [errors?.length ? `${name}-error` : null, hint ? `${name}-hint` : null].filter(Boolean).join(" ") || undefined;
}

export function Field({
  name,
  label,
  type = "text",
  autoComplete,
  defaultValue,
  errors,
  hint,
  required = true,
  disabled,
  min,
  max,
  step,
  inputMode,
}: {
  name: string;
  label: string;
  type?: string;
  autoComplete?: string;
  defaultValue?: string | number;
  errors?: string[];
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number | "any";
  inputMode?: "text" | "numeric" | "decimal" | "tel" | "email" | "url";
}) {
  const fieldErrors = useFieldErrors(name, errors);
  return (
    <FieldShell name={name} label={label} hint={hint} errors={fieldErrors}>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        required={required}
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        inputMode={inputMode}
        aria-invalid={Boolean(fieldErrors?.length)}
        aria-describedby={describedBy(name, hint, fieldErrors)}
        className={inputClass}
      />
    </FieldShell>
  );
}

export function TextArea({
  name,
  label,
  defaultValue,
  hint,
  rows = 4,
  required = false,
  disabled,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  hint?: string;
  rows?: number;
  required?: boolean;
  disabled?: boolean;
}) {
  const fieldErrors = useFieldErrors(name);
  return (
    <FieldShell name={name} label={label} hint={hint} errors={fieldErrors}>
      <textarea
        id={name}
        name={name}
        rows={rows}
        defaultValue={defaultValue}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(fieldErrors?.length)}
        aria-describedby={describedBy(name, hint, fieldErrors)}
        className={inputClass}
      />
    </FieldShell>
  );
}

export function Select({
  name,
  label,
  options,
  defaultValue,
  hint,
  disabled,
  onChange,
}: {
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string;
  hint?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
}) {
  const fieldErrors = useFieldErrors(name);
  return (
    <FieldShell name={name} label={label} hint={hint} errors={fieldErrors}>
      <select
        id={name}
        name={name}
        defaultValue={defaultValue}
        disabled={disabled}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        aria-invalid={Boolean(fieldErrors?.length)}
        aria-describedby={describedBy(name, hint, fieldErrors)}
        className={inputClass}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function FileField({
  name,
  label,
  accept,
  hint,
  required = false,
}: {
  name: string;
  label: string;
  accept: string;
  hint?: string;
  required?: boolean;
}) {
  const fieldErrors = useFieldErrors(name);
  return (
    <FieldShell name={name} label={label} hint={hint} errors={fieldErrors}>
      <input
        id={name}
        name={name}
        type="file"
        accept={accept}
        required={required}
        aria-invalid={Boolean(fieldErrors?.length)}
        aria-describedby={describedBy(name, hint, fieldErrors)}
        className="text-sm file:mr-3 file:rounded-md file:border file:border-zinc-300 file:bg-white file:px-3 file:py-1.5 file:text-sm dark:file:border-zinc-700 dark:file:bg-zinc-900"
      />
    </FieldShell>
  );
}

export function Checkbox({
  name,
  label,
  defaultChecked,
  hint,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
  hint?: string;
}) {
  const fieldErrors = useFieldErrors(name);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name={name}
          defaultChecked={defaultChecked}
          aria-invalid={Boolean(fieldErrors?.length)}
          className="h-4 w-4"
        />
        {label}
      </label>
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
      {fieldErrors?.length ? <p className="text-sm text-red-700">{fieldErrors[0]}</p> : null}
    </div>
  );
}

export function SubmitButton({
  children,
  pendingText = "Kaydediliyor…",
  variant = "primary",
  name,
  value,
}: {
  children: ReactNode;
  pendingText?: string;
  variant?: "primary" | "secondary" | "danger";
  /** Aynı formda birden fazla düğme varsa hangisine basıldığını bildirir. */
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  const styles = {
    primary: "bg-lime-300 text-zinc-950 hover:bg-lime-200 shadow-[0_0_18px_-8px_rgba(198,241,53,0.9)]",
    secondary: "border border-zinc-300 dark:border-zinc-700",
    danger: "border border-red-300 text-red-700 hover:bg-red-50",
  }[variant];
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={`self-start rounded-md px-4 py-2 text-sm font-medium disabled:opacity-60 ${styles}`}
    >
      {pending ? pendingText : children}
    </button>
  );
}
