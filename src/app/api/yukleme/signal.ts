/** Next.js'in yönlendirme ve "bulunamadı" sinyalleri (ör. oturum yoksa requireUser giriş sayfasına yönlendirir). */
export function nextSignal(err: unknown): "redirect" | "not-found" | null {
  const digest = err && typeof err === "object" && "digest" in err ? String((err as { digest: unknown }).digest) : "";
  if (digest.startsWith("NEXT_REDIRECT")) return "redirect";
  if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || digest === "NEXT_NOT_FOUND") return "not-found";
  return null;
}
