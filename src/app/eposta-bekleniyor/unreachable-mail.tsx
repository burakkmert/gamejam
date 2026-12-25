"use client";

import { useId, useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { PERSONAL_OPTION, RESEND_OPTION, UNREACHABLE_BUTTON, type SwitchKind } from "@/modules/accounts/personal-email-rules";
import { resendFromScreenAction, switchEmailAction } from "./actions";

/**
 * "Doğrulama mailine ulaşamadım" → "Tekrar gönder" ya da "Kişisel e-postamla devam et".
 * Düğmeler aria-expanded ile açılıp kapanır; klavye ve ekran okuyucuyla kullanılır.
 */
export function UnreachableMail({ kind, needsPassword }: { kind: SwitchKind; needsPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [personal, setPersonal] = useState(false);
  const optionsId = useId();
  const personalId = useId();
  const button = "gj-dugme-cizgi self-start text-sm";

  return (
    <div className="flex flex-col gap-4">
      <button type="button" className={button} aria-expanded={open} aria-controls={optionsId} onClick={() => setOpen((o) => !o)}>
        {UNREACHABLE_BUTTON}
      </button>
      {open && (
        <div id={optionsId} role="group" aria-label={UNREACHABLE_BUTTON} className="flex flex-col gap-4 rounded-2xl border-2 p-4">
          <p className="text-sm">
            Önce spam / gereksiz klasörüne bakın. Gelmediyse yeni bağlantı isteyin ya da kişisel e-postanızla devam edin.
          </p>
          <ActionForm action={resendFromScreenAction}>
            <SubmitButton variant="secondary" pendingText="Gönderiliyor…">
              {RESEND_OPTION}
            </SubmitButton>
          </ActionForm>
          <button
            type="button"
            className={button}
            aria-expanded={personal}
            aria-controls={personalId}
            onClick={() => setPersonal((p) => !p)}
          >
            {PERSONAL_OPTION}
          </button>
          {personal && (
            <div id={personalId}>
              <ActionForm action={switchEmailAction}>
                <p className="text-sm">
                  {kind === "student-first"
                    ? "Doğrulama kişisel adresinize gider ve bundan sonra bu adresle giriş yaparsınız. Okul adresiniz \"doğrulanmadı\" olarak saklanır; öğrenciliğinizi organizasyon ekibi başvurunuzdaki transkriptle doğrular."
                    : "Doğrulama kişisel adresinize gider ve bundan sonra bu adresle giriş yaparsınız."}
                </p>
                <Field name="email" label="Kişisel e-posta" type="email" autoComplete="email" />
                {kind === "student-first" && (
                  <Field name="studentNumber" label="Öğrenci numarası" inputMode="numeric" hint="5–12 haneli; transkriptinizle karşılaştırılır." />
                )}
                {needsPassword && (
                  <Field name="password" label="Şifreniz" type="password" autoComplete="current-password" hint="Güvenliğiniz için hesabınızın şifresini girin." />
                )}
                <SubmitButton pendingText="Gönderiliyor…">Doğrulama bağlantısını bu adrese gönder</SubmitButton>
              </ActionForm>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
