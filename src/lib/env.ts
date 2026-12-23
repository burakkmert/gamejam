import { parseEnv } from "./env-schema";

// Uygulama açılırken bir kez doğrulanır; eksik ayar varsa hemen hata verir.
export const env = parseEnv(process.env);
