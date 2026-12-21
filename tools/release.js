import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";
const manifest = JSON.parse(readFileSync("manifest.json"));
assert.equal(manifest.manifest_version, 3);
assert.equal(
  manifest.version,
  JSON.parse(readFileSync("package.json")).version,
);
assert.deepEqual(manifest.permissions, [
  "activeTab",
  "alarms",
  "declarativeNetRequestWithHostAccess",
  "storage",
]);
assert.deepEqual(manifest.host_permissions, [
  "https://api.chess.com/*",
  "https://lichess.org/*",
]);
assert.equal(manifest.content_scripts.length, 2);
manifest.content_scripts.pop();
assert.deepEqual(manifest.content_scripts[0].js, ["scripts/content.js"]);
assert.deepEqual(
  [...manifest.content_scripts[0].matches].sort(),
  ["www.chess.com", "chess.com"]
    .flatMap((host) =>
      ["game/*", "live/game/*", "analysis/game/*", "play/online*"].map(
        (path) => "https://" + host + "/" + path,
      ),
    )
    .sort(),
);
const files = {};
for (const path of [
  "manifest.json",
  "images/icon.png",
  "vendor/chess.js",
  "vendor/LICENSE.txt",
  "popup/popup.html",
  "popup/popup.js",
  "popup/popup.css",
  "popup/settings.html",
  "popup/settings.js",
  "scripts/game-controls.css",
  ...[
    "background",
    "archive-watch",
    "content",
    "errors",
    "http",
    "journal",
    "messages",
    "lichess",
    "pgn",
    "review",
    "request-headers",
    "platforms/chess-com",
    "platforms/game-url",
  ].map((name) => "scripts/" + name + ".js"),
]) {
  const data = readFileSync(path);
  files[path] = path.endsWith(".png")
    ? data
    : Buffer.from(data.toString().replaceAll("\r\n", "\n"));
}
files["manifest.json"] = Buffer.from(JSON.stringify(manifest, null, 2) + "\n");
files["scripts/platforms/optional.js"] = Buffer.from(
  "export const optionalGame=()=>null, optionalKey=()=>false, recordMessage=null;\n",
);
for (const [path, data] of Object.entries(files)) {
  if (!path.endsWith(".png"))
    assert.doesNotMatch(
      data.toString(),
      /chessgames\.com|olga-data|read-record/i,
    );
}
const zip = zipSync(files, { level: 9, mtime: new Date(2020, 0, 1) });
mkdirSync("dist", { recursive: true });
writeFileSync("dist/chess-analysis-" + manifest.version + ".zip", zip);
console.log(
  Object.values(files).reduce((n, b) => n + b.length, 0),
  "bytes raw",
  zip.length,
  "zip",
  createHash("sha256").update(zip).digest("hex"),
);
