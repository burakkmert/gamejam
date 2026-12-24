import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { PASSWORD_HINT } from "@/modules/auth/password.schema";
import { registerAction } from "./actions";
import { AuthShell } from "@/components/auth-shell";
import { RoomPageHead } from "@/components/room/page-head";

export const metadata: Metadata = { title: "Oyuncu kaydı" };

export default function RegisterPage() {
  return (
    <AuthShell>
      <RoomPageHead
        zone="account"
        title="Yeni oyuncu"
        lead="Öğrenci kaydı: üniversite öğrenci e-posta adresinizle kayıt olun. Adresinize bir doğrulama bağlantısı gönderilir."
      />
      <ActionForm action={registerAction}>
        <Field name="name" label="Ad soyad" autoComplete="name" />
        <Field name="email" label="Öğrenci e-postası" type="email" autoComplete="email" />
        <Field name="newPassword" label="Şifre" type="password" autoComplete="new-password" hint={PASSWORD_HINT} />
        <Field name="confirmPassword" label="Şifre (tekrar)" type="password" autoComplete="new-password" />
        <SubmitButton pendingText="Hesap açılıyor…">Kayıt ol</SubmitButton>
      </ActionForm>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Eğitmen ya da jüriyseniz hesabınızı organizasyon ekibi davetle açar.</p>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Hesabınız var mı?{" "}
        <Link href="/giris" className="font-bold text-zinc-900 underline-offset-4 hover:underline dark:text-white">
          Giriş yapın
        </Link>
      </p>
    </AuthShell>
  );
}
