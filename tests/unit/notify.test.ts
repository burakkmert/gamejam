import { describe, expect, it } from "vitest";
import { renderEmail, renderHtml, renderText, TEMPLATE_DEFAULTS, TEMPLATE_KEYS, unknownVariables } from "@/modules/notify/template";

describe("e-posta şablonları", () => {
  it("değişkenleri doldurur, bilinmeyenleri boş bırakır", () => {
    expect(renderText("Merhaba {{ad}}, {{etkinlik}} {{ bilinmeyen }}!", { ad: "Ayşe", etkinlik: "Jam" })).toBe("Merhaba Ayşe, Jam !");
  });

  it("kullanıcı verisini HTML'de kaçışlar", () => {
    expect(renderHtml("Merhaba {{ad}}\nSatır", { ad: '<script>alert("x")</script>' })).toBe(
      "Merhaba &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;<br>Satır",
    );
  });

  it("şablonun kendisindeki HTML de çalışmaz", () => {
    expect(renderHtml("<b>{{ad}}</b>", { ad: "A" })).toBe("&lt;b&gt;A&lt;/b&gt;");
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
