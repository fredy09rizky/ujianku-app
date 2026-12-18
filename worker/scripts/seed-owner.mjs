import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { adminPasswordProblem } from "../../packages/shared/src/password-policy.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const workerDir = path.resolve(here, "..");
const rootDir = path.resolve(workerDir, "..");
const wranglerBin = path.join(rootDir, "node_modules", "wrangler", "bin", "wrangler.js");

function readArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const remote = process.argv.includes("--remote");

const wranglerExists = fs.existsSync(wranglerBin);
if (!wranglerExists) {
  console.error("Wrangler tidak ditemukan. Jalankan npm install terlebih dahulu.");
  process.exit(1);
}

// Audit #41: a password passed as an argument is visible in the process list and
// lands in shell history. Refuse it instead of merely warning, so it cannot
// become a habit.
if (process.argv.includes("--password")) {
  console.error(
    "Jangan berikan password lewat argumen (tercatat di riwayat shell dan daftar proses).\n" +
      "Jalankan tanpa --password agar ditanyakan interaktif, atau set variabel lingkungan SEED_OWNER_PASSWORD.",
  );
  process.exit(1);
}

let username = readArg("--username");
let password = process.env.SEED_OWNER_PASSWORD ?? "";
let nama = readArg("--nama");

if (!username || !password) {
  if (!process.stdin.isTTY) {
    console.error(
      "Saat berjalan non-interaktif, berikan --username, --nama, dan variabel lingkungan SEED_OWNER_PASSWORD.",
    );
    process.exit(1);
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  if (!username) {
    username = (await rl.question("Username owner: ")).trim();
  }
  if (!password) {
    password = (await rl.question("Password owner (minimal 12 karakter): ")).trim();
  }
  if (!nama) {
    nama = (await rl.question("Nama tampilan owner: ")).trim();
  }
  rl.close();
}

username = (username ?? "").trim();
password = password ?? "";
nama = (nama ?? "").trim() || username;

if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) {
  console.error("Username harus 3-32 karakter: huruf, angka, titik, garis bawah, atau strip.");
  process.exit(1);
}
const passwordProblem = adminPasswordProblem(password, username);
if (passwordProblem) {
  console.error(passwordProblem);
  process.exit(1);
}

const salt = randomBytes(16);
const iterations = 30_000;
const derived = pbkdf2Sync(password, salt, iterations, 32, "sha256");
const hash = `pbkdf2-sha256$${iterations}$${salt.toString("base64url")}$${derived.toString("base64url")}`;
const escapeSql = (value) => value.replaceAll("'", "''");

const sql = `INSERT INTO admin (username, pw_hash, nama_display, role, status, active_session_id, created_at)
VALUES ('${escapeSql(username)}', '${escapeSql(hash)}', '${escapeSql(nama)}', 'OWNER', 'AKTIF', NULL, '${new Date().toISOString()}')
ON CONFLICT(username) DO UPDATE SET
  pw_hash = excluded.pw_hash,
  nama_display = excluded.nama_display,
  role = 'OWNER',
  status = 'AKTIF',
  active_session_id = NULL,
  last_active_at = NULL;
`;

const sqlPath = path.join(workerDir, ".tmp-seed.sql");
fs.writeFileSync(sqlPath, sql, "utf8");

try {
  execFileSync(
    process.execPath,
    [
      wranglerBin,
      "d1",
      "execute",
      "ujianku-db",
      remote ? "--remote" : "--local",
      "--file",
      sqlPath,
    ],
    { cwd: workerDir, stdio: "inherit" },
  );
  console.log(`Akun OWNER @${username} siap dipakai di database ${remote ? "remote" : "lokal"}.`);
} finally {
  fs.rmSync(sqlPath, { force: true });
}
