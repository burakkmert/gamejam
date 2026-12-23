import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/server";
import { logoutAction } from "@/app/panel/actions";
import { ChangePasswordForm } from "./change-password-form";
import { AuthShell } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Şifre değiştir" };

export default function ChangePasswordPage() {
  return (
    <AuthShell>
      <Suspense fallback={<p className="text-zinc-500">Yükleniyor…</p>}>
        <ChangePasswordContent />
      </Suspense>
    </AuthShell>
  );
}

async function ChangePasswordContent() {
  // Şifresini değiştirmek zorunda olan kullanıcı da bu sayfaya girebilir.
  const user = await requireUser({ allowPendingPasswordChange: true });

  return (
    <>
      <div className="flex flex-col gap-1">
        {!user.mustChangePassword && (
          <Link href="/panel" className="text-sm text-zinc-500 hover:underline">
            ← Panel
          </Link>
        )}
        <h1 className="text-2xl font-semibold">Şifre değiştir</h1>
        {user.mustChangePassword ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Hesabınız size geçici bir şifreyle verildi. Devam etmek için kendi şifrenizi belirleyin.
          </p>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Şifreniz değişince diğer cihazlardaki oturumlarınız kapanır.
          </p>
        )}
      </div>
      <ChangePasswordForm />
      <form action={logoutAction}>
        <button type="submit" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
          Çıkış yap
        </button>
      </form>
    </>
  );
}
