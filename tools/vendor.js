import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("vendor", { recursive: true });
writeFileSync(
  "vendor/chess.js",
  readFileSync("node_modules/chess.js/dist/esm/chess.js", "utf8").split(
    "//# sourceMappingURL",
  )[0],
);
copyFileSync("node_modules/chess.js/LICENSE", "vendor/LICENSE.txt");

copyFileSync(
  "node_modules/chess.js/dist/types/chess.d.ts",
  "vendor/chess.d.ts",
);
