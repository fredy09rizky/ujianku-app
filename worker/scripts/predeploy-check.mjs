/**
 * Guards the client gate before a deploy.
 *
 * `MIN_APP_BUILD` in `wrangler.jsonc` controls which APK builds may call
 * `/app/*`. Raising it above the versionCode this repository builds would block
 * every student still on the previous APK, so this check refuses that deploy
 * unless the values agree. Lowering it is always allowed.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");

function read(path) {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

const wrangler = read("worker/wrangler.jsonc");
const gateMatch = /"MIN_APP_BUILD"\s*:\s*"(\d+)"/.exec(wrangler);
if (!gateMatch) {
  console.error(
    "predeploy-check: `vars.MIN_APP_BUILD` tidak ditemukan di worker/wrangler.jsonc.",
  );
  process.exit(1);
}

const appConfig = read("apps/mobile/app.config.ts");
const buildMatch = /APP_BUILD_CODE\s*=\s*(\d+)/.exec(appConfig);
if (!buildMatch) {
  console.error("predeploy-check: `APP_BUILD_CODE` tidak ditemukan di apps/mobile/app.config.ts.");
  process.exit(1);
}

const minBuild = Number.parseInt(gateMatch[1], 10);
const apkBuild = Number.parseInt(buildMatch[1], 10);
if (minBuild > apkBuild) {
  console.error(
    `predeploy-check: MIN_APP_BUILD=${minBuild} lebih tinggi dari APP_BUILD_CODE=${apkBuild}.`,
  );
  console.error(
    "Deploy sekarang akan memblokir APK yang sudah beredar. Turunkan nilai itu,",
  );
  console.error("atau naikkan APP_BUILD_CODE lalu bagikan APK barunya lebih dulu.");
  process.exit(1);
}

console.log(`predeploy-check: MIN_APP_BUILD=${minBuild} <= APP_BUILD_CODE=${apkBuild} (aman).`);
