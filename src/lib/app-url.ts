/** E-postalardaki bağlantılar için uygulamanın tam adresi (sonda / olmadan). */
export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}
