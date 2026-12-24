import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";
import { AuthShell } from "@/components/auth-shell";
import { RoomPageHead } from "@/components/room/page-head";

export const metadata: Metadata = { title: "Oyuncu Girişi" };

export default function LoginPage() {
  return (
    <AuthShell>
      <RoomPageHead
        zone="account"
        title="Oyuncu Girişi"
        lead="Giriş yap. Hesabınız organizasyon ekibi tarafından oluşturulur."
      />
      <LoginForm />
      <div className="flex flex-wrap justify-between gap-3 text-sm text-zinc-600 dark:text-zinc-400">
        <Link href="/sifremi-unuttum" className="hover:underline">
          Şifremi unuttum
        </Link>
        <Link href="/kayit" className="font-bold text-zinc-900 underline-offset-4 hover:underline dark:text-white">
          Öğrenci kaydı
        </Link>
      </div>
    </AuthShell>
  );
}
