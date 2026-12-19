import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const workerDir = path.resolve(here, "..");
const rootDir = path.resolve(workerDir, "..");
const mobileDir = path.join(rootDir, "apps", "mobile");
const devVarsPath = path.join(workerDir, ".dev.vars");
const envPath = path.join(mobileDir, ".env.local");

const args = process.argv.slice(2);
const force = args.includes("--force");
const apiIndex = args.indexOf("--api");
const apiUrl = apiIndex >= 0 ? args[apiIndex + 1] : "http://127.0.0.1:8787";

if (fs.existsSync(devVarsPath) && !force) {
  console.error("worker/.dev.vars sudah ada. Jalankan dengan --force untuk membuat kunci baru.");
  process.exit(1);
}

const base64url = (buffer) => buffer.toString("base64url");

const masterKey = base64url(randomBytes(32));
const tokenPepper = base64url(randomBytes(32));
const sessionSecret = base64url(randomBytes(32));

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pkcs8 = privateKey.export({ type: "pkcs8", format: "der" });
const spki = publicKey.export({ type: "spki", format: "der" });
const rawPublic = spki.subarray(spki.length - 32);

const devVars = [
  `MASTER_KEY=${masterKey}`,
  `TOKEN_PEPPER=${tokenPepper}`,
  `SESSION_SECRET=${sessionSecret}`,
  `SERVER_SIGN_PRIV=${base64url(pkcs8)}`,
  `SERVER_SIGN_PUB=${base64url(rawPublic)}`,
  `ENVIRONMENT=development`,
  // Local smoke only; the Worker accepts it only when ENVIRONMENT != production.
  "KEY_ATTESTATION_TEST_TOKEN=ujianku-local-attestation-test-token-01",
  "",
].join("\n");

fs.writeFileSync(devVarsPath, devVars, "utf8");
fs.writeFileSync(
  envPath,
  [
    `EXPO_PUBLIC_API_URL=${apiUrl}`,
    `EXPO_PUBLIC_SERVER_SIGN_PUB=${base64url(rawPublic)}`,
    `EXPO_PUBLIC_APK_SIGNATURE_SHA256=`,
    "",
  ].join("\n"),
  "utf8",
);

console.log("Kunci pengembangan dibuat.");
console.log(`- worker/.dev.vars (rahasia lokal, jangan di-commit)`);
console.log(`- apps/mobile/.env.local (URL API + public verify key)`);
console.log("");
console.log(`SERVER_SIGN_PUB: ${base64url(rawPublic)}`);
console.log(`API untuk aplikasi: ${apiUrl}`);
console.log("");
console.log("Untuk produksi:");
console.log("- wrangler secret put MASTER_KEY / TOKEN_PEPPER / SESSION_SECRET /");
console.log("  SERVER_SIGN_PRIV / SERVER_SIGN_PUB di folder worker/");
console.log("- Set EXPO_PUBLIC_API_URL dan EXPO_PUBLIC_SERVER_SIGN_PUB saat build EAS.");
console.log("- Isi EXPO_PUBLIC_APK_SIGNATURE_SHA256 dengan hash sertifikat APK rilis.");
console.log("");
console.log("Langkah berikutnya: npm run db:migrate:local && npm run seed:owner");

const fingerprint = createHash("sha256").update(rawPublic).digest("hex").slice(0, 12);
console.log(`Key id (12 hex pertama): ${fingerprint}`);
