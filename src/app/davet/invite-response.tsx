"use client";

// Davete cevap: cevap verilince düğmeler ve son tarih cümlesi kalkar, yerine sonuç ve "Panele git" gelir.

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { FormAlert, SubmitButton } from "@/components/form";
import type { FormAction } from "@/lib/form-state";

export function InviteResponse({ action, deadline }: { action: FormAction; deadline: ReactNode }) {
  const [state, formAction] = useActionState(action, {});

  if (state.done) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert message={state.message} tone="success" />
        <PanelLink />
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {deadline}
      <FormAlert message={state.message} />
      <div className="flex flex-wrap gap-3">
        <SubmitButton name="answer" value="yes" pendingText="Kaydediliyor…">
          Katılıyorum
        </SubmitButton>
        <SubmitButton
          name="answer"
          value="no"
          variant="danger"
          pendingText="Kaydediliyor…"
          confirm="Daveti reddedersiniz; yeriniz sıradaki yedek adaya verilir. Bu karar geri alınamaz."
        >
          Katılamıyorum
        </SubmitButton>
      </div>
      <p className="text-xs text-zinc-500">Bu bağlantı yalnızca bir kez kullanılabilir.</p>
    </form>
  );
}

export function PanelLink() {
  return (
    <Link href="/panel" className="self-start text-sm font-medium hover:underline">
      Panele git →
    </Link>
  );
}
