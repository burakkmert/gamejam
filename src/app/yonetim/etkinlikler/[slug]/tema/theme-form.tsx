"use client";

// Tema formu: renkler değiştikçe ön izleme ve kontrast uyarısı anında güncellenir.

import { useState } from "react";
import { ActionForm, Select, SubmitButton } from "@/components/form";
import type { FormAction } from "@/lib/form-state";
import {
  FONT_IDS,
  FONT_OPTIONS,
  fontStack,
  HEX_COLOR,
  HOME_BLOCK_IDS,
  HOME_BLOCKS,
  readableTextOn,
  themeContrastWarnings,
  type HomeBlock,
} from "@/modules/events/theme";

export function ThemeForm({
  action,
  initial,
  disabled,
}: {
  action: FormAction;
  initial: { primaryColor: string; secondaryColor: string; fontFamily: string; homeLayout: HomeBlock[] };
  disabled: boolean;
}) {
  const [primary, setPrimary] = useState(initial.primaryColor);
  const [secondary, setSecondary] = useState(initial.secondaryColor);
  const [font, setFont] = useState(initial.fontFamily);
  const warnings = themeContrastWarnings(primary, secondary);
  const valid = HEX_COLOR.test(primary) && HEX_COLOR.test(secondary);

  return (
    <ActionForm action={action}>
      <div className="grid gap-4 sm:grid-cols-2">
        <ColorInput name="primaryColor" label="Ana renk" value={primary} onChange={setPrimary} disabled={disabled} />
        <ColorInput name="secondaryColor" label="İkincil renk" value={secondary} onChange={setSecondary} disabled={disabled} />
      </div>

      <Select
        name="fontFamily"
        label="Başlık yazı tipi"
        defaultValue={initial.fontFamily}
        options={FONT_IDS.map((id) => ({ value: id, label: FONT_OPTIONS[id].label }))}
        disabled={disabled}
        onChange={setFont}
      />

      {warnings.length > 0 && (
        <ul role="alert" className="list-disc rounded-md border border-amber-300 bg-amber-50 py-2 pr-3 pl-8 text-sm text-amber-900">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <p className="mb-3 text-xs text-zinc-500">Ön izleme</p>
        {valid && (
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="rounded-md px-4 py-2 text-lg font-semibold"
              style={{ backgroundColor: primary, color: readableTextOn(primary), fontFamily: fontStack(font) }}
            >
              Oyun Geliştirme Kampı
            </span>
            <span className="rounded-md px-3 py-1 text-sm font-medium" style={{ backgroundColor: secondary, color: readableTextOn(secondary) }}>
              Başvurular açık
            </span>
          </div>
        )}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Ana sayfa düzeni</legend>
        <p className="text-xs text-zinc-500">
          Bloklar küçük numaradan büyüğe sıralanır. 0 yazılan blok ziyaretçilere gösterilmez.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {HOME_BLOCK_IDS.map((id) => {
            const position = initial.homeLayout.indexOf(id);
            return (
              <label key={id} className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                {HOME_BLOCKS[id]}
                <input
                  type="number"
                  name={`block_${id}`}
                  min={0}
                  max={99}
                  defaultValue={position === -1 ? 0 : position + 1}
                  disabled={disabled}
                  className="w-16 rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                />
              </label>
            );
          })}
        </div>
      </fieldset>

      {!disabled && (
        <div className="flex flex-wrap gap-3">
          <SubmitButton name="intent" value="draft" variant="secondary">
            Taslak olarak kaydet
          </SubmitButton>
          <SubmitButton name="intent" value="publish">
            Kaydet ve yayınla
          </SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

function ColorInput({
  name,
  label,
  value,
  onChange,
  disabled,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} seçici`}
          value={HEX_COLOR.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          disabled={disabled}
          className="h-10 w-12 cursor-pointer rounded border border-zinc-300 dark:border-zinc-700"
        />
        <input
          id={name}
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          pattern="#[0-9A-Fa-f]{6}"
          className="w-32 rounded-md border border-zinc-300 px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>
    </div>
  );
}
