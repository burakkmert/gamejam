// Etkinlik alt sayfalarındaki temalı şerit: etkinliğin logosu, adı ve rengi, başlık yazı tipiyle.
// Oda başlığının (RoomPageHead) içinde, başlığın altında durur; oda başlığını ve kart düzenini değiştirmez.
// Etkinliğin ana sayfasına dönen bağlantıdır.

import Link from "next/link";
import { fileUrl } from "@/lib/storage/files";
import { loadEventTheme } from "@/modules/events/theme-loader";
import { themeStyle } from "@/modules/events/theme-style";

export async function EventThemeBand({ event }: { event: { id: string; slug: string; name: string; activeThemeId: string | null } }) {
  const theme = await loadEventTheme(event);
  return (
    <Link
      href={`/etkinlik/${event.slug}`}
      data-etkinlik-temasi={theme ? `v${theme.version}` : "varsayilan"}
      style={themeStyle(theme)}
      className="flex w-fit max-w-full items-center gap-3 rounded-2xl bg-[var(--primary)] px-4 py-2 text-sm font-bold text-[var(--on-primary)] underline-offset-4 hover:underline"
    >
      <span aria-hidden>←</span>
      {theme?.logoFileId && (
        // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
        <img src={fileUrl(theme.logoFileId)} alt="" className="h-7 w-auto shrink-0" />
      )}
      <span className="truncate" style={{ fontFamily: "var(--font-heading)" }}>
        {event.name}
      </span>
    </Link>
  );
}
