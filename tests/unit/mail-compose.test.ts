// E-postaların son biçimi (lib/mail/compose.ts): konu, gönderen ve neden bilgisi, metinle aynı HTML.
// Doğrulama ve şifre sıfırlama e-postalarının metni; ekranlarda gösterilen spam notu.

import { describe, expect, it } from "vitest";
import { finalizeMail, mailFooter, platformSubject, textToHtml } from "@/lib/mail/compose";
import { MAIL_DELIVERY_TIP, mailSenderAddress } from "@/lib/mail/status";
import { verifyMail } from "@/modules/accounts/register";
import { passwordResetMail } from "@/modules/auth/password-mails";

const APP = "https://gamejam-site.vercel.app";

/** HTML'den görünen metni çıkarır: etiketler atılır, kaçışlar çözülür, boşluklar sadeleşir. */
function visibleText(html: string): string {
  const body = html.slice(html.indexOf("<body"), html.indexOf("</body>"));
  return body
    .replace(/<body[^>]*>/, "")
    .replace(/<br>/g, " ")
    .replace(/<\/?a\b[^>]*>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const plain = (text: string) => text.replace(/\s+/g, " ").trim();

describe("e-postanın son biçimi", () => {
  it("konuda Game Jam Platformu geçer; iki kez eklenmez; satır sonu konuya giremez", () => {
    expect(platformSubject("Jam 2027: başvurunuz alındı")).toBe("Game Jam Platformu: Jam 2027: başvurunuz alındı");
    expect(platformSubject("Game Jam Platformu: e-posta adresinizi doğrulayın")).toBe("Game Jam Platformu: e-posta adresinizi doğrulayın");
    expect(platformSubject("Duyuru\r\nBcc: kurban@ornek.com")).toBe("Game Jam Platformu: Duyuru Bcc: kurban@ornek.com");
  });

  it("metnin sonuna kimin gönderdiği, sitenin adresi ve neden geldiği eklenir", () => {
    const mail = finalizeMail({ to: "a@b.co", subject: "Konu", text: "Merhaba Ayşe,\n\nGövde." }, APP);
    expect(mail.text.startsWith("Merhaba Ayşe,\n\nGövde.\n\n")).toBe(true);
    expect(mail.text).toContain(mailFooter(APP));
    expect(mail.text).toContain(`Bu e-postayı Game Jam Platformu (Balıkesir Üniversitesi Bilgisayar Mühendisliği) gönderdi: ${APP}`);
    expect(mail.text).toContain("bu e-posta adresiyle açılmış bir hesap, başvuru ya da işlem olduğu için gönderildi");
  });

  it("HTML sürümü düz metinle aynı içeriği taşır", () => {
    const text = "Merhaba Ali,\n\nBağlantı: https://x.example/a?b=1&c=2.\nİkinci satır.\n\nSon paragraf.";
    const mail = finalizeMail({ to: "a@b.co", subject: "s", text }, APP);
    expect(visibleText(mail.html)).toBe(plain(mail.text));
    expect(mail.html).toContain('<html lang="tr">');
  });

  it("bağlantı HTML'de tam adresiyle görünür; cümle sonundaki nokta bağlantıya girmez", () => {
    const html = textToHtml("Açın: https://x.example/eposta-dogrula?token=a&b=1.");
    expect(html).toContain('<a href="https://x.example/eposta-dogrula?token=a&amp;b=1">https://x.example/eposta-dogrula?token=a&amp;b=1</a>.');
  });

  it("metindeki etiket ve betikler HTML olarak yorumlanmaz", () => {
    const mail = finalizeMail({ to: "a@b.co", subject: "s", text: 'Merhaba <script>alert("x")</script> <b>Ali</b>' }, APP);
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>");
    expect(mail.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &lt;b&gt;Ali&lt;/b&gt;");
  });

  it("bağlantı içine konan tırnak href'ten taşamaz", () => {
    const html = textToHtml('https://x.example/?a="onmouseover=alert(1)');
    expect(html).not.toContain('"onmouseover');
    expect(html).toContain("&quot;onmouseover=alert(1)");
  });
});

describe("doğrulama ve şifre sıfırlama e-postaları", () => {
  const verifyLink = `${APP}/eposta-dogrula?token=abc`;
  const resetLink = `${APP}/sifre-sifirla?token=xyz`;

  it("doğrulama e-postası: konu, neden, tam bağlantı ve son bağlantı notu", () => {
    const mail = verifyMail("a@ogr.ornek.edu.tr", "Ayşe", verifyLink);
    expect(mail.subject).toBe("Game Jam Platformu: e-posta adresinizi doğrulayın");
    expect(mail.text).toContain(`Bu e-postayı, Game Jam Platformu'nda (${APP}) bu e-posta adresiyle bir hesap açıldığı için aldınız.`);
    expect(mail.text.split("\n")).toContain(verifyLink);
    expect(mail.text).toContain("24 saat geçerlidir ve yalnızca bir kez kullanılabilir");
    expect(mail.text).toContain("Birden fazla doğrulama e-postası aldıysanız en sonuncusundaki bağlantıyı kullanın");
    expect(mail).not.toHaveProperty("html");
    const final = finalizeMail(mail, APP);
    expect(final.subject).toBe(mail.subject);
    expect(final.html).toContain(`>${verifyLink.replace("&", "&amp;")}</a>`);
    expect(visibleText(final.html)).toBe(plain(final.text));
  });

  it("şifre sıfırlama e-postası: konu, neden, tam bağlantı ve son bağlantı notu", () => {
    const mail = passwordResetMail({ to: "a@b.co", name: "Ali", link: resetLink, validMinutes: 60 });
    expect(mail.subject).toBe("Game Jam Platformu: şifre sıfırlama bağlantınız");
    expect(mail.text).toContain(`Bu e-postayı, Game Jam Platformu'nda (${APP}) bu e-posta adresiyle kayıtlı hesabınız için şifre sıfırlama istendiği için aldınız.`);
    expect(mail.text.split("\n")).toContain(resetLink);
    expect(mail.text).toContain("60 dakika geçerlidir ve yalnızca bir kez kullanılabilir");
    expect(mail.text).toContain("Birden fazla sıfırlama e-postası aldıysanız en sonuncusundaki bağlantıyı kullanın");
    expect(mail.text).toContain("Bu isteği siz yapmadıysanız bu e-postayı dikkate almayın; şifreniz değişmez.");
    const final = finalizeMail(mail, APP);
    expect(final.html).toContain(`>${resetLink}</a>`);
    expect(visibleText(final.html)).toBe(plain(final.text));
  });
});

describe("ekrandaki e-posta notu ve gönderen adres", () => {
  it("spam ve son bağlantı notu istenen metindir", () => {
    expect(MAIL_DELIVERY_TIP).toBe(
      "Mail birkaç dakika içinde gelmezse spam klasörüne bakın. Birden fazla mail geldiyse en sonuncusundaki bağlantıyı kullanın.",
    );
  });

  it("gönderen adres MAIL_FROM'dan okunur; gönderim kapalıysa gösterilmez", () => {
    const smtp = { SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587" };
    expect(mailSenderAddress({ ...smtp, MAIL_FROM: "Game Jam Platformu <hesap@gmail.com>" })).toBe("hesap@gmail.com");
    expect(mailSenderAddress({ ...smtp, MAIL_FROM: "hesap@gmail.com" })).toBe("hesap@gmail.com");
    expect(mailSenderAddress({ MAIL_FROM: "hesap@gmail.com" })).toBeNull();
    expect(mailSenderAddress({ ...smtp, MAIL_FROM: "" })).toBeNull();
  });
});
