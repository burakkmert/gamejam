import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { AuthShell } from "@/components/auth-shell";
import { RoomPageHead } from "@/components/room/page-head";

export const metadata: Metadata = { title: "Oyuncu Girişi" };

export default function LoginPage({ searchParams }: PageProps<"/giris">) {
  return (
    <AuthShell>
      <RoomPageHead
        zone="account"
        title="Oyuncu Girişi"
        lead="Öğrenci, eğitmen, jüri ve organizatör aynı yerden girer."
      />
      <Suspense fallback={null}>
        <RegisteredNote searchParams={searchParams} />
      </Suspense>
      <LoginForm />
      <div className="flex flex-wrap justify-between gap-3 text-sm text-zinc-600 dark:text-zinc-400">
        <Link href="/sifremi-unuttum" className="hover:underline">
          Şifremi unuttum
        </Link>
        <Link href="/kayit" className="font-bold text-zinc-900 underline-offset-4 hover:underline dark:text-white">
          Kayıt ol
        </Link>
      </div>
    </AuthShell>
  );
}

/** Kayıttan sonra oturum açılamadıysa (hesap açıldı) kişi buraya gelir. */
async function RegisteredNote({ searchParams }: { searchParams: PageProps<"/giris">["searchParams"] }) {
  const { kayit } = await searchParams;
  if (kayit !== "tamam") return null;
  return (
    <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950">
      Hesabınız açıldı. Giriş yapın; e-posta doğrulama ekranı açılacak.
    </p>
  );
}
