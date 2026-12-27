import { describe, expect, it } from "vitest";
import { textToHtml } from "@/lib/mail/compose";
import { renderEmail, renderText, TEMPLATE_DEFAULTS, TEMPLATE_KEYS, unknownVariables } from "@/modules/notify/template";

describe("e-posta şablonları", () => {
  it("değişkenleri doldurur, bilinmeyenleri boş bırakır", () => {
    expect(renderText("Merhaba {{ad}}, {{etkinlik}} {{ bilinmeyen }}!", { ad: "Ayşe", etkinlik: "Jam" })).toBe("Merhaba Ayşe, Jam !");
  });

  it("kullanıcı verisini HTML'de kaçışlar", () => {
    const html = textToHtml(renderEmail({ subject: "s", body: "Merhaba {{ad}}\nSatır" }, { ad: '<script>alert("x")</script>' }).text);
    expect(html).toContain("<p>Merhaba &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;<br>\nSatır</p>");
    expect(html).not.toContain("<script>");
  });

  it("şablonun kendisindeki HTML de çalışmaz", () => {
    const html = textToHtml(renderEmail({ subject: "s", body: "<b>{{ad}}</b>" }, { ad: "A" }).text);
    expect(html).toContain("<p>&lt;b&gt;A&lt;/b&gt;</p>");
    expect(html).not.toContain("<b>");
  });

  it("konu satırına satır sonu giremez (başlık enjeksiyonu)", () => {
    const mail = renderEmail({ subject: "{{baslik}}", body: "x" }, { baslik: "Duyuru\r\nBcc: kurban@ornek.com" });
    expect(mail.subject).toBe("Duyuru Bcc: kurban@ornek.com");
    expect(mail.subject).not.toMatch(/[\r\n]/);
  });

  it("listede olmayan değişkenleri bulur; nesne özellikleri değişken sayılmaz", () => {
    expect(unknownVariables("{{ad}} {{sifre}} {{constructor}} {{etkinlik}}")).toEqual(["sifre", "constructor"]);
    expect(renderText("{{constructor}}", {})).toBe("");
  });

  it("bütün varsayılan şablonlar yalnızca izinli değişkenleri kullanır", () => {
    for (const key of TEMPLATE_KEYS) {
      const t = TEMPLATE_DEFAULTS[key];
      expect(unknownVariables(t.subject + t.body), key).toEqual([]);
    }
  });
});
