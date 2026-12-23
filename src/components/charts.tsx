"use client";

// İstatistik paneli grafikleri (Recharts). Renkler temaya göre CSS değişkenlerinden gelir (globals.css,
// --viz-*): doğrulanmış kategorik paletin açık ve koyu adımları. Tek serili grafik tek renktir;
// iki serili grafikte açıklama (legend) vardır. Her grafiğin üzerine gelince değer kutusu çıkar ve
// aynı veri sayfada tablo olarak da durur (renge bağlı kalmadan okunabilsin diye).

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";

const AXIS = { fontSize: 11, fill: "var(--viz-text-2)" };
const GRID = "var(--viz-grid)";

function ChartTooltip({ active, payload, label, unit }: Partial<TooltipContentProps<number, string>> & { unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-white/10 dark:bg-zinc-900">
      <p className="mb-1 font-medium text-zinc-900 dark:text-zinc-100">{label}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300">
          <span aria-hidden className="size-2 rounded-sm" style={{ background: p.color }} />
          {payload.length > 1 && <span>{p.name}:</span>}
          <span className="font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
            {typeof p.value === "number" ? p.value.toLocaleString("tr-TR") : p.value}
            {unit}
          </span>
        </p>
      ))}
    </div>
  );
}

/** Yatay çubuk grafik: uzun etiketli dağılımlar (durum, fakülte). */
export function HBarChart({ data, unit = "" }: { data: readonly { label: string; value: number }[]; unit?: string }) {
  const height = Math.max(120, data.length * 34 + 30);
  const longest = Math.max(...data.map((d) => d.label.length), 4);
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={[...data]} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={Math.min(200, longest * 7 + 12)} tick={AXIS} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: "var(--viz-hover)" }} content={<ChartTooltip unit={unit} />} />
          <Bar dataKey="value" name="Sayı" fill="var(--viz-1)" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Dikey çubuk grafik: kısa etiketli dağılımlar (sınıf, kategori). */
export function VBarChart({ data, unit = "" }: { data: readonly { label: string; value: number }[]; unit?: string }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={[...data]} margin={{ top: 8, right: 8, bottom: 4, left: -16 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval={0} />
          <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: "var(--viz-hover)" }} content={<ChartTooltip unit={unit} />} />
          <Bar dataKey="value" name="Sayı" fill="var(--viz-1)" radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Oturum bazında devam oranı (0–100). Eşik çizgisi yatay referans olarak çizilir. */
export function RateLineChart({ data, threshold }: { data: readonly { label: string; value: number | null }[]; threshold: number }) {
  const rows = data.map((d) => ({ ...d, threshold }));
  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 4, left: -16 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval="preserveStartEnd" />
          <YAxis domain={[0, 100]} tick={AXIS} axisLine={false} tickLine={false} unit="%" />
          <Tooltip cursor={{ stroke: "var(--viz-text-2)", strokeDasharray: "3 3" }} content={<ChartTooltip unit="%" />} />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--viz-text-2)" }} />
          <Line
            type="monotone"
            dataKey="value"
            name="Devam oranı"
            stroke="var(--viz-1)"
            strokeWidth={2}
            dot={{ r: 4, fill: "var(--viz-1)", stroke: "var(--viz-surface)", strokeWidth: 2 }}
            activeDot={{ r: 6 }}
            connectNulls
            isAnimationActive={false}
          />
          <Line
            type="linear"
            dataKey="threshold"
            name="Sertifika eşiği"
            stroke="var(--viz-text-2)"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Yıllar arası karşılaştırma: başvuru ve onaylı katılımcı (aynı ölçek, tek eksen). */
export function YearCompareChart({ data }: { data: readonly { label: string; applications: number; confirmed: number }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={[...data]} margin={{ top: 8, right: 8, bottom: 4, left: -16 }} barCategoryGap="24%" barGap={2}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: "var(--viz-hover)" }} content={<ChartTooltip />} />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--viz-text-2)" }} />
          <Bar dataKey="applications" name="Başvuru" fill="var(--viz-series-1)" radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false} />
          <Bar dataKey="confirmed" name="Onaylı katılımcı" fill="var(--viz-series-2)" radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
