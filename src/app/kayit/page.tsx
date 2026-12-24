import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { RoomPageHead } from "@/components/room/page-head";
import { openEventsForStaff, personalEmailOpen } from "@/modules/accounts/register";
import { REGISTER_KINDS, STAFF_ROLES } from "@/modules/accounts/role-request-rules";
import { PASSWORD_HINT } from "@/modules/auth/password.schema";
import { ROLE_LABELS } from "@/modules/events/labels";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Oyuncu kaydı" };

export default function RegisterPage() {
  return (
    <AuthShell>
      <RoomPageHead
        zone="account"
        title="Yeni oyuncu"
        lead="Öğrenciler üniversite e-postasıyla kayıt olur. Eğitmen, jüri ve organizasyon ekibi her e-postayla kayıt olabilir; rolleri onayla verilir."
      />
      <Suspense fallback={<p className="text-zinc-500">Yükleniyor…</p>}>
        <Form />
      </Suspense>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Eğitmen ya da jüriyseniz hesabınızı organizasyon ekibi davetle de açabilir.</p>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Hesabınız var mı?{" "}
        <Link href="/giris" className="font-bold text-zinc-900 underline-offset-4 hover:underline dark:text-white">
          Giriş yapın
        </Link>
      </p>
    </AuthShell>
  );
}

async function Form() {
  await connection();
  const [events, personalOpen] = await Promise.all([openEventsForStaff(), personalEmailOpen()]);
  return (
    <RegisterForm
      personalOpen={personalOpen}
      kinds={REGISTER_KINDS}
      roles={STAFF_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
      events={events.map((e) => ({ value: e.id, label: e.name }))}
      passwordHint={PASSWORD_HINT}
    />
  );
}
