import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { PASSWORD_HINT } from "@/modules/auth/password.schema";
import { registerAction } from "./actions";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Öğrenci kaydı" };

export default function RegisterPage() {
  return (
    <AuthShell>
      <div className="flex flex-col gap-1">
        <Link href="/" className="text-sm text-zinc-500 hover:underline">
          ← Ana sayfa
        </Link>
        <h1 className="text-2xl font-semibold">Öğrenci kaydı</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Üniversite öğrenci e-posta adresinizle kayıt olun. Adresinize bir doğrulama bağlantısı gönderilir.
        </p>
      </div>
      <ActionForm action={registerAction}>
        <Field name="name" label="Ad soyad" autoComplete="name" />
        <Field name="email" label="Öğrenci e-postası" type="email" autoComplete="email" />
        <Field name="newPassword" label="Şifre" type="password" autoComplete="new-password" hint={PASSWORD_HINT} />
        <Field name="confirmPassword" label="Şifre (tekrar)" type="password" autoComplete="new-password" />
        <SubmitButton pendingText="Hesap açılıyor…">Kayıt ol</SubmitButton>
      </ActionForm>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Hesabınız var mı?{" "}
        <Link href="/giris" className="font-medium hover:underline">
          Giriş yapın
        </Link>
      </p>
    </AuthShell>
  );
}
