// HTML5 oyunu ayrı kökenden, sandbox'lı iframe içinde gösterir (kabul testi 23).
// sandbox="allow-scripts": oyunun betikleri çalışır ama allow-same-origin olmadığı için
// çerezlere, depolamaya ve bu sayfanın içeriğine erişemez; üst sayfayı yönlendiremez, form gönderemez.

import { GAME_IFRAME_SANDBOX } from "@/modules/games/html5";
import { gamePlayUrl, hasSeparateGamesOrigin } from "@/modules/games/origin";

export function GamePlayer({ versionId, entryPath, title }: { versionId: string; entryPath: string; title: string }) {
  if (!hasSeparateGamesOrigin()) {
    return (
      <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Oyun alanı yapılandırılmamış: GAMES_ORIGIN uygulama adresinden farklı olmalı. Güvenlik gereği oyun bu adresten çalıştırılmaz.
      </p>
    );
  }
  return (
    <iframe
      src={gamePlayUrl(versionId, entryPath)}
      title={`${title} (oyun)`}
      sandbox={GAME_IFRAME_SANDBOX}
      referrerPolicy="no-referrer"
      loading="lazy"
      className="aspect-video w-full rounded-md border border-zinc-200 bg-black dark:border-zinc-800"
    />
  );
}
