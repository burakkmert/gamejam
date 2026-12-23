import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "./forgot-password-form";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Şifremi unuttum" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <div className="flex flex-col gap-1">
        <Link href="/giris" className="text-sm text-zinc-500 hover:underline">
          ← Giriş
        </Link>
        <h1 className="text-2xl font-semibold">Şifremi unuttum</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          E-posta adresinizi girin; yeni şifre belirlemeniz için bir bağlantı gönderelim.
        </p>
      </div>
      <ForgotPasswordForm />
    </AuthShell>
  );
}
