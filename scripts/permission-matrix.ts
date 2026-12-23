// docs/permission-matrix.md dosyasını yeniden üretir:  npm run docs:permissions

import { writeFileSync } from "node:fs";
import { renderPermissionMatrix } from "../src/lib/authz/matrix";

writeFileSync("docs/permission-matrix.md", renderPermissionMatrix());
console.log("docs/permission-matrix.md güncellendi.");
