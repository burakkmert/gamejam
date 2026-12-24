// Kritik işlem onayı: geri dönüşsüz işlem düğmeleri onay penceresi açar.
// Kaynak taranır; tür denetimi variant="danger" için confirm'i zaten zorunlu tutar, bu test ise
// variant="danger" kullanmayan geri dönüşsüz işlemlerin de onaylı kaldığını ve confirm() kullanılmadığını gösterir.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Dosyadaki <SubmitButton ...> açılış etiketleri (çok satırlı olabilir). */
function submitButtons(text: string): string[] {
  return [...text.matchAll(/<SubmitButton\b[\s\S]*?>/g)].map((m) => m[0]);
}

const all = files(SRC).map((path) => ({ path: path.slice(SRC.length + 1).replaceAll("\\", "/"), text: readFileSync(path, "utf8") }));

describe("kritik işlem onayı", () => {
  it('variant="danger" kullanan her düğmede onay metni var', () => {
    const missing = all.flatMap(({ path, text }) =>
      submitButtons(text)
        .filter((tag) => tag.includes('variant="danger"') && !/\bconfirm=/.test(tag))
        .map((tag) => `${path}: ${tag}`),
    );
    expect(missing).toEqual([]);
    // Taramanın gerçekten düğme bulduğunu da göster.
    expect(all.flatMap(({ text }) => submitButtons(text)).filter((t) => t.includes('variant="danger"')).length).toBeGreaterThanOrEqual(17);
  });

  it.each([
    ["etkinlik/[slug]/juri/[gameId]/page.tsx", 'value="submit"'], // jüri puanını kesinleştirme
    ["etkinlik/[slug]/takim/[teamId]/oyun/page.tsx", "Kesinleştir"], // oyun sürümünü kesinleştirme
    ["yonetim/etkinlikler/[slug]/secim/page.tsx", "sonuçları uygula"], // seçim sonuçlarını kesinleştirme
    ["yonetim/etkinlikler/[slug]/hakedis/page.tsx", "Hakedişi onayla"],
    ["yonetim/etkinlikler/[slug]/hakedis/page.tsx", "Ödendi olarak"],
    ["yonetim/kullanicilar/page.tsx", "Pasifleştir"], // hesap pasifleştirme
    ["yonetim/etkinlikler/[slug]/page.tsx", 'variant="danger"'], // arşivleme
  ])("%s içindeki geri dönüşsüz işlem (%s) onaylı", (file, marker) => {
    const text = readFileSync(join(SRC, "app", file), "utf8");
    const tags = [...text.matchAll(/<SubmitButton\b[\s\S]*?<\/SubmitButton>/g)].map((m) => m[0]).filter((t) => t.includes(marker));
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toMatch(/\bconfirm=/);
  });

  it("tarayıcının confirm() penceresi kullanılmıyor", () => {
    const uses = all.filter(({ text }) => /(?<![\w.])(window\.)?confirm\(/.test(text)).map(({ path }) => path);
    expect(uses).toEqual([]);
  });

  it("onay penceresi <dialog> ile, Vazgeç / Evet düğmeleri ve odak dönüşüyle kurulu", () => {
    const form = readFileSync(join(SRC, "components/form.tsx"), "utf8");
    expect(form).toContain("<dialog");
    expect(form).toContain("showModal()");
    expect(form).toContain("aria-labelledby");
    expect(form).toContain("aria-describedby");
    expect(form).toMatch(/Vazgeç/);
    expect(form).toMatch(/Evet/);
    expect(form).toMatch(/onClose=\{\(\) => triggerRef\.current\?\.focus\(\)\}/);
  });
});
