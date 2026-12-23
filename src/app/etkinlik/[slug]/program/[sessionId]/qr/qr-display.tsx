"use client";

// Ekrandaki QR her 60 saniyelik pencerede yenilenir. Yeni kod sunucudan alınır;
// imza anahtarı tarayıcıya hiç gelmez.

import { useEffect, useState } from "react";
import { qrCodeAction } from "../../actions";

export function QrDisplay({
  eventId,
  sessionId,
  initial,
}: {
  eventId: string;
  sessionId: string;
  initial: { svg: string; refreshAt: number };
}) {
  const [qr, setQr] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const wait = Math.max(qr.refreshAt - Date.now(), 0) + 500;
    const timer = setTimeout(async () => {
      const next = await qrCodeAction(eventId, sessionId);
      if ("error" in next) setError(next.error);
      else setQr(next);
    }, wait);
    return () => clearTimeout(timer);
  }, [qr, eventId, sessionId]);

  if (error) return <p className="text-red-700">{error}</p>;
  return (
    <div
      className="aspect-square w-full max-w-md rounded-lg bg-white p-4"
      // SVG sunucuda qrcode kütüphanesiyle üretilir; içinde kullanıcı girdisi yoktur.
      dangerouslySetInnerHTML={{ __html: qr.svg }}
    />
  );
}
