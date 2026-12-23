import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Giriş yap" };

export default function LoginPage() {
  return (
    <AuthShell>
      <div className="flex flex-col gap-1">
        <Link href="/" className="text-sm text-zinc-500 hover:underline">
          ← Ana sayfa
        </Link>
        <h1 className="text-2xl font-semibold">Giriş yap</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Hesabınız organizasyon ekibi tarafından oluşturulur.
        </p>
      </div>
      <LoginForm />
      <div className="flex justify-between text-sm text-zinc-600 dark:text-zinc-400">
        <Link href="/sifremi-unuttum" className="hover:underline">
          Şifremi unuttum
        </Link>
        <Link href="/kayit" className="font-medium hover:underline">
          Öğrenci kaydı
        </Link>
      </div>
    </AuthShell>
  );
}
