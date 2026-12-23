import { ActionForm, Checkbox, Field, SubmitButton, TextArea } from "@/components/form";
import { toLocalInput } from "@/lib/datetime";
import type { FormAction } from "@/lib/form-state";

export function SessionForm({
  action,
  candidates,
  initial,
  submitLabel,
  resetOnSuccess = false,
}: {
  action: FormAction;
  candidates: { userId: string; name: string; role: "INSTRUCTOR" | "ASSISTANT" }[];
  initial?: {
    title: string;
    description: string;
    location: string;
    startsAt: Date;
    endsAt: Date;
    staffIds: string[];
  };
  submitLabel: string;
  resetOnSuccess?: boolean;
}) {
  return (
    <ActionForm action={action} resetOnSuccess={resetOnSuccess}>
      <Field name="title" label="Başlık" defaultValue={initial?.title} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="startsAt" label="Başlangıç" type="datetime-local" defaultValue={initial ? toLocalInput(initial.startsAt) : ""} />
        <Field name="endsAt" label="Bitiş" type="datetime-local" defaultValue={initial ? toLocalInput(initial.endsAt) : ""} />
        <Field name="location" label="Konum" required={false} defaultValue={initial?.location} />
      </div>
      <TextArea name="description" label="Açıklama" rows={3} defaultValue={initial?.description} />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Eğitmenler</legend>
        {candidates.length === 0 && (
          <p className="text-xs text-zinc-500">Önce Roller sekmesinden etkinliğe eğitmen ya da yardımcı eğitmen atayın.</p>
        )}
        {candidates.map((c) => (
          <Checkbox
            key={c.userId}
            name={`staff_${c.userId}`}
            label={`${c.name} (${c.role === "INSTRUCTOR" ? "eğitmen" : "yardımcı eğitmen"})`}
            defaultChecked={initial?.staffIds.includes(c.userId)}
          />
        ))}
      </fieldset>
      <SubmitButton>{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
