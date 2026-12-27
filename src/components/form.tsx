"use client";

// Formlarda tekrar eden parçalar.
//
// <ActionForm> bir server action'ı çalıştırır; hata ve başarı mesajını kendisi gösterir,
// alan hatalarını içindeki <Field>, <TextArea>, <Select> bileşenlerine iletir.
// Böylece sunucu bileşeni olan sayfalar ayrı bir istemci dosyası yazmadan form kurabilir.

import { createContext, useActionState, useContext, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import type { FormAction, FormState } from "@/lib/form-state";
import {
  DIRECT_UPLOAD_PREFIX,
  PREPARE_ENDPOINT,
  uploadPercent,
  uploadUrl,
  type PreparedUpload,
  type UploadTarget,
} from "@/lib/upload-progress";

export type { FormState } from "@/lib/form-state";

const FieldErrorsContext = createContext<FormState["fieldErrors"]>(undefined);
/** İlerlemeli yükleme sürerken düğmeler "gönderiliyor" durumunda kalır. */
const UploadingContext = createContext(false);

const inputClass = "gj-girdi disabled:opacity-60";

export function FormAlert({ message, tone = "error" }: { message?: string; tone?: "error" | "success" }) {
  if (!message) return null;
  const styles =
    tone === "error"
      ? "border-red-300 bg-red-50 text-red-800 dark:border-red-400/50 dark:bg-red-950/50 dark:text-red-200"
      : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-400/50 dark:bg-emerald-950/50 dark:text-emerald-200";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-2xl border-2 px-4 py-2.5 text-sm font-medium ${styles}`}>
      {message}
    </p>
  );
}

export function ActionForm({
  action,
  children,
  className = "flex flex-col gap-4",
  resetOnSuccess = false,
  upload,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  /** Başarılı gönderimden sonra alanları temizle (ör. listeye yeni kayıt eklerken). */
  resetOnSuccess?: boolean;
  /**
   * Dosya yüklenen formlar: JavaScript açıkken form /api/yukleme adresine gönderilir ve yükleme yüzdesi
   * gösterilir. Aynı server action çalışır. JavaScript kapalıyken form `action` ile bugünkü gibi gider.
   */
  upload?: UploadTarget;
}) {
  const [actionState, formAction] = useActionState(action, {});
  const [uploadState, setUploadState] = useState<{ state: FormState; round: number }>({ state: {}, round: 0 });
  const [percent, setPercent] = useState<number | null>(null);
  const router = useRouter();
  const state = upload ? uploadState.state : actionState;

  function sendWithProgress(event: FormEvent<HTMLFormElement>) {
    if (!upload) return;
    event.preventDefault();
    if (percent !== null) return; // süren yükleme bitmeden ikinci gönderim yok
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    const finish = (next: FormState) => {
      setPercent(null);
      setUploadState((s) => ({ state: next, round: s.round + 1 }));
      if (next.done) router.refresh();
    };
    setPercent(0);
    void sendDirect(upload, data, setPercent).then(finish, () =>
      finish({ message: "Bağlantı koptu; dosya yüklenemedi. Lütfen tekrar deneyin." }),
    );
  }

  const resetKey = resetOnSuccess && state.done ? `${JSON.stringify(state)}#${uploadState.round}` : "form";
  return (
    <form action={formAction} onSubmit={upload ? sendWithProgress : undefined} className={className} noValidate>
      <FormAlert message={state.message} tone={state.done ? "success" : "error"} />
      <UploadingContext.Provider value={percent !== null}>
        <FieldErrorsContext.Provider value={state.fieldErrors}>
          {/* Başarıdan sonra key değişince form yeniden çizilir ve alanlar temizlenir. */}
          <div key={resetKey} className="contents">
            {children}
          </div>
        </FieldErrorsContext.Provider>
      </UploadingContext.Provider>
      {percent !== null && <UploadProgress percent={percent} />}
    </form>
  );
}

/** XMLHttpRequest ile gönderir; yükleme yüzdesini `onProgress`e verir. */
function xhrSend(
  method: string,
  url: string,
  body: XMLHttpRequestBodyInit,
  headers: Record<string, string>,
  onProgress: (loaded: number) => void,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.responseType = "text";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded);
    };
    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = null;
      }
      resolve({ status: xhr.status, body: parsed });
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("abort"));
    xhr.send(body);
  });
}

/**
 * Dosyaları doğrudan depoya yükler, sonra formu dosyasız gönderir (bkz. lib/storage/direct-upload-rules.ts):
 * her dosya için sunucudan kısa süreli bir adres alınır, dosya oraya PUT ile gider; formda dosyanın yerine
 * yükleme kimliği kalır. Sunucu dosyayı denetler ve kalıcı yerine yazar.
 */
async function sendDirect(target: UploadTarget, data: FormData, setPercent: (p: number) => void): Promise<FormState> {
  const files: { field: string; file: File }[] = [];
  for (const [field, value] of data.entries()) {
    if (typeof value === "object" && value !== null && "size" in value && value.size > 0) files.push({ field, file: value as File });
  }
  const total = files.reduce((sum, f) => sum + f.file.size, 0);
  let done = 0;
  const report = (loaded: number) => setPercent(uploadPercent(done + loaded, total) ?? 0);

  const ids: { field: string; id: string }[] = [];
  for (const { field, file } of files) {
    const prepareQuery = uploadUrl(target).split("?")[1];
    const res = await fetch(`${PREPARE_ENDPOINT}?${prepareQuery}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ field, name: file.name, size: file.size, type: file.type }),
    });
    const prepared = (await res.json().catch(() => null)) as (PreparedUpload & FormState) | null;
    if (!res.ok || !prepared?.url) return prepared?.message ? prepared : { message: `Yükleme başlatılamadı (HTTP ${res.status}).` };
    const put = await xhrSend("PUT", prepared.url, file, prepared.headers ?? {}, report);
    if (put.status < 200 || put.status >= 300) {
      return { message: `Dosya depoya yüklenemedi (HTTP ${put.status}). Lütfen tekrar deneyin.`, fieldErrors: { [field]: ["Yüklenemedi."] } };
    }
    done += file.size;
    report(0);
    ids.push({ field, id: prepared.id });
  }

  for (const field of new Set(ids.map((i) => i.field))) data.delete(field);
  for (const { field, id } of ids) data.append(`${DIRECT_UPLOAD_PREFIX}${field}`, id);
  // Boş dosya alanları (seçilmemiş) formdan çıkar: sunucuda "dosya seçilmedi" sayılırlar.
  for (const [field, value] of [...data.entries()]) {
    if (typeof value === "object" && value !== null && "size" in value && value.size === 0) data.delete(field);
  }
  setPercent(100);
  const res = await xhrSend("POST", uploadUrl(target), data, {}, () => undefined);
  const body = res.body as FormState | null;
  return body && typeof body === "object" ? body : { message: `Yükleme başarısız oldu (HTTP ${res.status}).` };
}

/** Gerçek yükleme olayından gelen yüzde. %100'den sonra sunucu dosyayı denetler ve kaydeder. */
function UploadProgress({ percent }: { percent: number }) {
  const label = percent < 100 ? `Yükleniyor: %${percent}` : "Yüklendi, işleniyor…";
  return (
    <div className="flex flex-col gap-1 sm:col-span-2" data-yukleme-ilerlemesi>
      <progress className="gj-ilerleme" max={100} value={percent} aria-label="Yükleme ilerlemesi" aria-valuetext={label} />
      <p className="text-xs font-bold tabular-nums" aria-live="polite">
        {label}
      </p>
    </div>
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
      <label htmlFor={name} className="text-sm font-bold">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${name}-hint`} className="text-xs text-zinc-500">
          {hint}
        </p>
      )}
      {errors?.length ? (
        <p id={`${name}-error`} className="text-sm text-red-700 dark:text-red-300">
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
        className="text-sm file:mr-3 file:min-h-10 file:rounded-full file:border-2 file:border-[var(--oda-girdi-kenar)] file:bg-[var(--oda-girdi)] file:px-4 file:text-sm file:font-bold file:text-[var(--oda-metin)]"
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
          className="h-5 w-5 accent-[var(--oda-mor)]"
        />
        {label}
      </label>
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
      {fieldErrors?.length ? <p className="text-sm text-red-700 dark:text-red-300">{fieldErrors[0]}</p> : null}
    </div>
  );
}

type SubmitButtonBase = {
  children: ReactNode;
  pendingText?: string;
  /** Aynı formda birden fazla düğme varsa hangisine basıldığını bildirir. */
  name?: string;
  value?: string;
  /** Onay penceresinin başlığı; boşsa "Emin misiniz?". */
  confirmTitle?: string;
};

/**
 * Geri dönüşsüz işlemlerde `confirm` verilir: basınca ne olacağını anlatan metin.
 * `variant="danger"` olan her düğmede zorunludur (tür denetimi bunu sağlar).
 */
export type SubmitButtonProps = SubmitButtonBase &
  ({ variant?: "primary" | "secondary"; confirm?: string } | { variant: "danger"; confirm: string });

const BUTTON_STYLES = {
  primary: "gj-dugme",
  secondary: "gj-dugme-cizgi",
  danger: "gj-dugme-cizgi !border-red-400 text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40",
} as const;

export function SubmitButton({ children, pendingText = "Kaydediliyor…", variant = "primary", name, value, confirm, confirmTitle }: SubmitButtonProps) {
  const { pending: submitting } = useFormStatus();
  const uploading = useContext(UploadingContext);
  const pending = submitting || uploading;
  const className = `self-start text-sm ${BUTTON_STYLES[variant]}`;
  const label = pending ? pendingText : children;
  if (confirm) {
    return (
      <ConfirmSubmit name={name} value={value} disabled={pending} className={className} title={confirmTitle} message={confirm} danger={variant === "danger"}>
        {label}
      </ConfirmSubmit>
    );
  }
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={className}>
      {label}
    </button>
  );
}

/**
 * Onaylı gönderim. Düğme yine bir submit düğmesidir: JavaScript kapalıyken form bugünkü gibi doğrudan gönderilir.
 * JavaScript açıkken tıklama (ve formdaki Enter) gönderimi durdurur, modal <dialog> açılır.
 * "Evet" aynı name/value ile formu gönderir; "Vazgeç" ve Esc pencereyi kapatır, odak düğmeye döner.
 */
function ConfirmSubmit({
  children,
  name,
  value,
  disabled,
  className,
  title = "Emin misiniz?",
  message,
  danger,
}: {
  children: ReactNode;
  name?: string;
  value?: string;
  disabled: boolean;
  className: string;
  title?: string;
  message: string;
  danger: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  return (
    <>
      <button
        ref={triggerRef}
        type="submit"
        name={name}
        value={value}
        disabled={disabled}
        aria-haspopup="dialog"
        className={className}
        onClick={(e) => {
          e.preventDefault();
          dialogRef.current?.showModal();
        }}
      >
        {children}
      </button>
      <dialog
        ref={dialogRef}
        className="gj-onay"
        aria-labelledby={`${id}-baslik`}
        aria-describedby={`${id}-metin`}
        onClose={() => triggerRef.current?.focus()}
      >
        <h2 id={`${id}-baslik`} className="text-lg font-extrabold">
          {title}
        </h2>
        <p id={`${id}-metin`} className="text-sm">
          {message}
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" autoFocus className="gj-dugme-cizgi text-sm" onClick={() => dialogRef.current?.close()}>
            Vazgeç
          </button>
          <button
            type="submit"
            name={name}
            value={value}
            className={`text-sm ${danger ? "gj-dugme gj-dugme-tehlike" : "gj-dugme"}`}
            onClick={() => dialogRef.current?.close()}
          >
            Evet
          </button>
        </div>
      </dialog>
    </>
  );
}
