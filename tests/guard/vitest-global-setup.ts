// Birim ve entegrasyon testlerinden önce: bağlantı adresleri yerel değilse hiçbir test başlamaz (local-only.ts).

import { assertLocalOnly } from "./local-only";

export default function setup() {
  assertLocalOnly(process.env, "Vitest");
}
