import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, "..", "..");
const wranglerBin = path.join(rootDir, "node_modules", "wrangler", "bin", "wrangler.js");
const workerDir = path.resolve(here, "..");

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const base = arg("--base", "http://127.0.0.1:8787").replace(/\/+$/, "");
const ownerUser = arg("--owner-user", "owner");

// Same rule as seed-owner/smoke: never accept the password as an argument.
if (process.argv.includes("--owner-pass")) {
  console.error(
    "Jangan berikan password lewat argumen. Set variabel lingkungan SEED_OWNER_PASSWORD.",
  );
  process.exit(1);
}
const ownerPass = process.env.SEED_OWNER_PASSWORD ?? "";
const debugPort = Number(arg("--port", "9333"));

if (!ownerPass) {
  console.error("Set variabel lingkungan SEED_OWNER_PASSWORD.");
  process.exit(1);
}

const candidates = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
];
const browserPath = candidates.find((candidate) => fs.existsSync(candidate));
if (!browserPath) {
  console.error("Edge/Chrome tidak ditemukan.");
  process.exit(1);
}

const profileDir = path.join(here, "..", ".tmp-ui-profile");
fs.rmSync(profileDir, { recursive: true, force: true });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERT GAGAL: ${message}`);
  }
}

function log(message) {
  console.log(`- ${message}`);
}

const browser = spawn(
  browserPath,
  [
    "--headless=new",
    "--disable-gpu",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

let socket;
let nextId = 1;
const pending = new Map();
const consoleErrors = [];

function send(method, params = {}) {
  const id = nextId;
  nextId += 1;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(
      `Evaluasi gagal: ${result.exceptionDetails.text} ${result.exceptionDetails.exception?.description ?? ""}`,
    );
  }
  return result.result.value;
}

async function waitFor(expression, timeoutMs = 15000, label = expression) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (await evaluate(expression)) {
        return;
      }
    } catch {
      // Page may be navigating.
    }
    await sleep(250);
  }
  throw new Error(`Timeout menunggu: ${label}`);
}

async function navigate(url) {
  await send("Page.navigate", { url });
  await sleep(400);
  await waitFor("document.readyState === 'complete'", 15000, `load ${url}`);
}

async function viewport(width, height) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
}

async function checkViewport(label) {
  const metrics = await evaluate(`(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyWidth: document.body.getBoundingClientRect().width,
    aside: document.querySelector("aside") ? getComputedStyle(document.querySelector("aside")).display : "absent",
    bottomNav: document.querySelector("nav[aria-label='Navigasi bawah']") ? getComputedStyle(document.querySelector("nav[aria-label='Navigasi bawah']")).display : "absent",
  }))()`);
  assert(
    metrics.scrollWidth <= metrics.innerWidth + 1,
    `${label}: tidak ada horizontal overflow (${metrics.scrollWidth} <= ${metrics.innerWidth})`,
  );
  return metrics;
}

async function checkPage(route, expectedText, width = 360) {
  await viewport(width, width < 600 ? 800 : 900);
  await navigate(`${base}${route}`);
  await waitFor(
    `document.body && document.body.innerText.includes(${JSON.stringify(expectedText)})`,
    20000,
    `${route} memuat "${expectedText}"`,
  );
  const metrics = await checkViewport(route);
  if (width < 600) {
    assert(metrics.aside === "none", `${route}: sidebar tersembunyi di mobile`);
    assert(metrics.bottomNav !== "none", `${route}: bottom nav tampil di mobile`);
  } else {
    assert(metrics.aside !== "none", `${route}: sidebar tampil di desktop`);
    assert(metrics.bottomNav === "none", `${route}: bottom nav tersembunyi di desktop`);
  }
  log(`${route} OK (${width}px)`);
}

async function main() {
  if (!process.argv.includes("--no-reset")) {
    log("Reset tabel rate limit lokal agar UI test idempoten");
    for (const table of ["attempt_log", "login_fail", "attestation_nonce"]) {
      execFileSync(
        process.execPath,
        [
          wranglerBin,
          "d1",
          "execute",
          "ujianku-db",
          "--local",
          "--command",
          `DELETE FROM ${table}`,
        ],
        { cwd: workerDir, stdio: "ignore" },
      );
    }
  }
  await waitForBrowser();
  const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const page = list.find((item) => item.type === "page");
  assert(page?.webSocketDebuggerUrl, "target browser tersedia");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        entry?.reject(new Error(message.error.message));
      } else {
        entry?.resolve(message.result);
      }
      return;
    }
    if (message.method === "Runtime.exceptionThrown") {
      consoleErrors.push(message.params.exceptionDetails?.text ?? "exception");
    }
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
      consoleErrors.push(
        message.params.args
          ?.map((item) => item.value ?? item.description ?? "")
          .join(" ") || "console.error",
      );
    }
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await viewport(360, 800);

  log("Buka halaman login di 360px");
  await navigate(`${base}/login`);
  await waitFor(
    "document.body.innerText.includes('Masuk ke AdminUjian')",
    15000,
    "halaman login",
  );
  const loginMetrics = await checkViewport("/login");
  assert(loginMetrics.aside === "absent", "login tanpa sidebar");
  const buttonColor = await evaluate(
    "getComputedStyle(document.querySelector('button[type=\"submit\"]')).backgroundColor",
  );
  assert(buttonColor === "rgb(37, 99, 235)", `warna tombol primer ${buttonColor}`);
  const hasHorizontalScroll = await evaluate(
    "document.documentElement.scrollWidth > window.innerWidth + 1",
  );
  assert(!hasHorizontalScroll, "login tidak overflow horizontal");

  log("Login lewat UI");
  await evaluate(`(() => {
    const setValue = (element, value) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    };
    setValue(document.querySelector('#login-username'), ${JSON.stringify(ownerUser)});
    setValue(document.querySelector('#login-password'), ${JSON.stringify(ownerPass)});
    return true;
  })()`);
  await sleep(350);
  await evaluate("document.querySelector('button[type=\"submit\"]').click(); true");
  await waitFor("location.pathname === '/'", 20000, "redirect dashboard");
  await waitFor(
    "document.body.innerText.includes('Dashboard')",
    20000,
    "dashboard setelah login",
  );
  assert(
    (await evaluate("sessionStorage.getItem('ujianku.admin.session')"))?.length > 40,
    "token sesi tersimpan",
  );
  await checkViewport("/");

  const exams = await evaluate(`(async () => {
    const token = sessionStorage.getItem('ujianku.admin.session');
    const response = await fetch('/admin/ujian', { headers: { Authorization: 'Bearer ' + token } });
    const payload = await response.json();
    return payload.data;
  })()`);
  assert(Array.isArray(exams) && exams.length > 0, "ada ujian untuk diuji");
  const exam = exams[0];
  const examWithStudents = exams.find((item) => item.sesi_count > 0) ?? exam;

  await checkPage("/ujian", "Kelola Ujian", 360);
  await checkPage("/siswa", "Kelola Siswa", 360);
  await checkPage("/kelas", "Kelas & Jurusan", 360);
  await checkPage(`/monitor?ujian_id=${examWithStudents.id}`, "Monitor", 360);
  await checkPage(`/aktivitas`, "Aktivitas", 360);
  await checkPage("/berita-acara", "Berita Acara", 360);
  await checkPage("/pengaturan", "Pengaturan", 360);
  await checkPage("/akun", "Akun", 360);
  await checkPage(`/ujian/${examWithStudents.id}/tokens`, "Kartu Token", 360);

  log("Verifikasi token tampil di kartu, QR hanya di lembar cetak");
  const tokenValue = await evaluate(`(async () => {
    const token = sessionStorage.getItem('ujianku.admin.session');
    const response = await fetch('/admin/ujian/${examWithStudents.id}/tokens', {
      headers: { Authorization: 'Bearer ' + token },
    });
    const payload = await response.json();
    return payload.data?.[0]?.token ?? '';
  })()`);
  assert(tokenValue.length === 6, "token 6 karakter tersedia untuk cetak");
  await waitFor(
    `document.body.innerText.includes(${JSON.stringify(tokenValue)})`,
    10000,
    "token tampil di halaman",
  );
  const qrOnScreen = await evaluate(
    "document.querySelectorAll('table img[src^=\"data:image/png\"]').length",
  );
  assert(qrOnScreen === 0, "tabel kartu token di layar tidak memuat QR (hemat tempat)");
  const sheetBefore = await evaluate("document.querySelectorAll('.print-page').length");
  assert(sheetBefore === 0, "lembar cetak tidak dimuat sebelum tombol Cetak ditekan");
  await evaluate("window.__ujkPrinted = false; window.print = () => { window.__ujkPrinted = true; }; true");
  await evaluate(`(() => {
    const button = Array.from(document.querySelectorAll('button')).find((item) =>
      item.textContent.includes('Cetak kartu'),
    );
    button?.click();
    return true;
  })()`);
  await waitFor(
    "window.__ujkPrinted === true && document.querySelectorAll('.print-page img').length > 0",
    30000,
    "QR lembar cetak disiapkan",
  );
  log("Virtualisasi lembar cetak: dipasang saat mencetak");
  await evaluate("window.dispatchEvent(new Event('afterprint')); true");
  await waitFor(
    "document.querySelectorAll('.print-page').length === 0",
    10000,
    "lembar cetak dilepas setelah afterprint",
  );
  log("Virtualisasi lembar cetak OK (dilepas setelah print)");

  log("Pencarian token di halaman kartu token");
  const tokenPeers = await evaluate(`(async () => {
    const token = sessionStorage.getItem('ujianku.admin.session');
    const response = await fetch('/admin/ujian/${examWithStudents.id}/tokens', {
      headers: { Authorization: 'Bearer ' + token },
    });
    const payload = await response.json();
    return (payload.data ?? []).map((row) => ({ nama: row.nama_display, username: row.username }));
  })()`);
  if (tokenPeers.length >= 2) {
    const [first, second] = tokenPeers;
    await navigate(`${base}/ujian/${examWithStudents.id}/tokens`);
    await waitFor("Boolean(document.querySelector('#cari-token'))", 15000, "input cari token");
    await evaluate(`(() => {
      const input = document.querySelector('#cari-token');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(first.username)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await waitFor(
      "document.body.innerText.includes('Menampilkan 1 dari')",
      10000,
      "hasil pencarian token",
    );
    const secondHidden = await evaluate(
      `!document.body.innerText.includes(${JSON.stringify(second.nama)})`,
    );
    assert(secondHidden, "pencarian token menyembunyikan siswa lain");
    // Printing while a search is active must only produce the matching cards.
    await evaluate(
      "window.__ujkPrinted = false; window.print = () => { window.__ujkPrinted = true; }; true",
    );
    await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll('button')).find((item) =>
        item.textContent.includes('Cetak kartu'),
      );
      button?.click();
      return true;
    })()`);
    await waitFor(
      "window.__ujkPrinted === true && document.querySelectorAll('.print-page .token-card').length === 1",
      30000,
      "cetak mengikuti hasil pencarian",
    );
    log("Cetak mengikuti hasil pencarian OK");
    await evaluate("window.dispatchEvent(new Event('afterprint')); true");
    await waitFor(
      "document.querySelectorAll('.print-page').length === 0",
      10000,
      "lembar cetak filtered dilepas",
    );
    await evaluate(`(() => {
      const input = document.querySelector('#cari-token');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'zzz-tidak-ada');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await waitFor(
      "document.body.innerText.includes('Tidak ada token yang cocok')",
      10000,
      "empty state pencarian token",
    );
    await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll('button')).find((item) =>
        item.textContent.includes('Hapus pencarian'),
      );
      button?.click();
      return true;
    })()`);
    await waitFor(
      `document.body.innerText.includes(${JSON.stringify(second.nama)})`,
      10000,
      "pencarian dihapus",
    );
    const counterGone = await evaluate("!document.body.innerText.includes('Menampilkan ')");
    assert(counterGone, "penghitung hasil pencarian hilang setelah dihapus");
    log("Pencarian token OK");
  } else {
    log("Pencarian token dilewati (butuh minimal 2 token di ujian uji)");
  }

  log("Verifikasi monitor menampilkan siswa");
  const monitorStudent = await evaluate(`(async () => {
    const token = sessionStorage.getItem('ujianku.admin.session');
    const response = await fetch('/admin/monitor?ujian_id=${examWithStudents.id}', {
      headers: { Authorization: 'Bearer ' + token },
    });
    const payload = await response.json();
    return payload.data?.siswa?.[0]?.nama_display ?? '';
  })()`);
  if (monitorStudent) {
    await waitFor(
      `document.body.innerText.includes(${JSON.stringify(monitorStudent)})`,
      10000,
      "nama siswa di monitor",
    );
  }

  await checkPage("/", "Dashboard", 1024);
  await checkPage("/ujian", "Kelola Ujian", 1024);
  await checkPage("/siswa", "Kelola Siswa", 1024);
  await checkPage("/kelas", "Kelas & Jurusan", 1024);
  await checkPage(`/monitor?ujian_id=${examWithStudents.id}`, "Monitor", 1024);

  // Catatan per student used to be clipped in the desktop table (only 2 badges +
  // a native tooltip). It now has a compact summary plus a real detail panel; this
  // verifies that the panel shows every flag/reason, not a truncated subset.
  log("Panel detail Catatan monitor menampilkan seluruh isi");
  const noteRow = await evaluate(`(async () => {
    const token = sessionStorage.getItem('ujianku.admin.session');
    const examsResponse = await fetch('/admin/ujian', {
      headers: { Authorization: 'Bearer ' + token },
    });
    const exams = (await examsResponse.json()).data ?? [];
    for (const item of exams) {
      if (!item.sesi_count) {
        continue;
      }
      const response = await fetch('/admin/monitor?ujian_id=' + item.id, {
        headers: { Authorization: 'Bearer ' + token },
      });
      const payload = await response.json();
      const rows = payload.data?.siswa ?? [];
      const flagged = rows.filter(
        (row) => row.flags.length > 0 || row.device_risk !== null || row.suspect.length > 0,
      );
      const row = flagged[0];
      if (row) {
        return {
          examId: item.id,
          nama: row.nama_display,
          flags: row.flags,
          suspect: row.suspect,
          riskFlags: row.device_risk?.flags ?? [],
          flaggedCount: flagged.length,
        };
      }
    }
    return null;
  })()`);
  if (noteRow) {
    await navigate(`${base}/monitor?ujian_id=${noteRow.examId}`);
    await waitFor(
      `document.body.innerText.includes(${JSON.stringify(noteRow.nama)})`,
      20000,
      "baris siswa dengan catatan",
    );
    const detailButtons = await evaluate(
      "document.querySelectorAll('button[aria-haspopup=\"dialog\"]').length",
    );
    assert(
      detailButtons === noteRow.flaggedCount,
      `setiap siswa bercatatan punya tombol detail (${detailButtons}/${noteRow.flaggedCount})`,
    );
    const nativeTooltips = await evaluate("document.querySelectorAll('tbody td[title]').length");
    assert(nativeTooltips === 0, "kolom Catatan tidak bergantung pada tooltip title");
    const opened = await evaluate(`(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr'));
      const target = rows.find((item) => item.innerText.includes(${JSON.stringify(noteRow.nama)}));
      const button = target?.querySelector('button[aria-haspopup="dialog"]');
      // Focus the trigger like a keyboard user would, so the modal remembers it
      // and restores focus when the panel closes.
      button?.focus();
      button?.click();
      return Boolean(button);
    })()`);
    assert(opened, "tombol detail catatan bisa diklik");
    await waitFor(
      "Boolean(document.querySelector('[role=\"dialog\"]'))",
      10000,
      "panel detail catatan",
    );
    const noteDetail = await evaluate(`(() => {
      const dialog = document.querySelector('[role="dialog"]');
      const read = (attribute) =>
        Array.from(dialog?.querySelectorAll('[' + attribute + ']') ?? []).map((item) =>
          item.getAttribute(attribute),
        );
      return {
        text: dialog?.innerText ?? '',
        flags: read('data-note-flag'),
        riskFlags: read('data-note-risk-flag'),
        suspect: read('data-note-suspect'),
      };
    })()`);
    assert(noteDetail.text.includes("Catatan siswa"), "panel detail catatan berjudul benar");
    assert(
      noteDetail.flags.length === noteRow.flags.length,
      `semua kejadian tercatat tampil (${noteDetail.flags.length}/${noteRow.flags.length})`,
    );
    assert(
      noteDetail.riskFlags.length === noteRow.riskFlags.length,
      `semua alasan risiko perangkat tampil (${noteDetail.riskFlags.length}/${noteRow.riskFlags.length})`,
    );
    assert(
      noteDetail.suspect.length === noteRow.suspect.length,
      `semua tanda perlu dicek tampil (${noteDetail.suspect.length}/${noteRow.suspect.length})`,
    );
    const focusInside = await evaluate(
      "Boolean(document.querySelector('[role=\"dialog\"]')?.contains(document.activeElement))",
    );
    assert(focusInside, "fokus keyboard masuk ke panel detail");
    await evaluate(
      "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true",
    );
    await waitFor(
      "!document.querySelector('[role=\"dialog\"]')",
      10000,
      "panel detail ditutup dengan Escape",
    );
    const focusReturned = await evaluate(
      "document.activeElement?.getAttribute('aria-haspopup') === 'dialog'",
    );
    assert(focusReturned, "fokus kembali ke tombol detail setelah panel ditutup");
    // Re-open the panel to verify it stays readable on a 360px screen.
    await evaluate(`(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr'));
      const target = rows.find((item) => item.innerText.includes(${JSON.stringify(noteRow.nama)}));
      const button = target?.querySelector('button[aria-haspopup="dialog"]');
      button?.focus();
      button?.click();
      return true;
    })()`);
    await waitFor(
      "Boolean(document.querySelector('[role=\"dialog\"]'))",
      10000,
      "panel detail dibuka ulang",
    );
    await viewport(360, 800);
    await sleep(250);
    const panelOverflow = await evaluate(
      "document.documentElement.scrollWidth > window.innerWidth + 1",
    );
    assert(!panelOverflow, "panel detail catatan tidak overflow horizontal di 360px");
    await evaluate(`(() => {
      const dialog = document.querySelector('[role="dialog"]');
      const close = Array.from(dialog?.querySelectorAll('button') ?? []).find(
        (item) => item.textContent.includes('Tutup') || item.getAttribute('aria-label') === 'Tutup',
      );
      close?.click();
      return true;
    })()`);
    await waitFor(
      "!document.querySelector('[role=\"dialog\"]')",
      10000,
      "panel detail catatan ditutup",
    );
    log("Panel detail catatan OK (isi lengkap, keyboard, 360px aman)");
  } else {
    log("Panel detail catatan dilewati (tidak ada siswa bercatatan di database uji)");
  }

  await checkPage("/aktivitas", "Aktivitas", 1024);
  await checkPage("/berita-acara", "Berita Acara", 1024);
  await checkPage("/pengaturan", "Pengaturan", 1024);
  await checkPage("/akun", "Akun", 1024);
  await checkPage(`/ujian/${examWithStudents.id}/tokens`, "Kartu Token", 1024);

  log("Buka modal buat ujian");
  await viewport(360, 800);
  await navigate(`${base}/ujian`);
  await waitFor("document.body.innerText.includes('Kelola Ujian')", 15000, "ujian");
  await evaluate(`(() => {
    const button = Array.from(document.querySelectorAll('button')).find((item) =>
      item.textContent.includes('Buat ujian'),
    );
    button?.click();
    return true;
  })()`);
  await waitFor(
    "document.body.innerText.includes('Buat ujian')",
    10000,
    "modal buat ujian",
  );
  const durationInput = await evaluate(
    "document.body.innerText.includes('Durasi') || Boolean(document.querySelector('input[name=\"durasi_menit\"]'))",
  );
  assert(!durationInput, "form ujian tidak lagi memuat input durasi");
  const modalOverflow = await evaluate(
    "document.documentElement.scrollWidth > window.innerWidth + 1",
  );
  assert(!modalOverflow, "modal tidak overflow horizontal di 360px");

  log("Pengaturan: retensi 30 hari dan field grace sudah dihapus");
  await navigate(`${base}/pengaturan`);
  await waitFor("document.body.innerText.includes('Pengaturan')", 15000, "pengaturan");
  const settingsView = await evaluate(`(() => {
    const text = document.body.innerText;
    return {
      hari30: text.includes('30 hari'),
      hari90: text.includes('90 hari'),
      graceField: Boolean(document.querySelector('#set-grace')),
      teksGrace: text.includes('Tenggang kirim offline'),
    };
  })()`);
  assert(settingsView.hari30, "pengaturan menyebut retensi 30 hari");
  assert(!settingsView.hari90, "pengaturan tidak lagi menyebut 90 hari");
  assert(!settingsView.graceField && !settingsView.teksGrace, "field grace sudah dihapus");

  log("Impor siswa: centang buat master default mati dan teks lama hilang");
  await navigate(`${base}/siswa`);
  await waitFor("document.body.innerText.includes('Kelola Siswa')", 15000, "siswa");
  await evaluate(`(() => {
    const button = Array.from(document.querySelectorAll('button')).find((item) =>
      item.textContent.includes('Impor CSV'),
    );
    button?.click();
    return true;
  })()`);
  await waitFor(
    "document.body.innerText.includes('Impor siswa dari CSV')",
    10000,
    "modal impor siswa",
  );
  const importView = await evaluate(`(() => {
    const box = document.querySelector('#import-buat-kelas-baru');
    const label = box?.closest('label')?.innerText ?? '';
    return {
      exists: Boolean(box),
      checked: Boolean(box?.checked),
      label,
      hasOldText: document.body.innerText.includes('Kelas baru dibuat otomatis'),
    };
  })()`);
  assert(importView.exists && importView.checked === false, "centang buat master default mati");
  assert(
    importView.label.includes("Buat kelas/jurusan baru bila belum ada"),
    "label centang impor jelas",
  );
  assert(!importView.hasOldText, "teks auto-create lama sudah hilang");

  log("Verifikasi pratinjau berita acara (blob iframe) tidak diblokir CSP");
  const preview = await evaluate(`(async () => {
    const token = sessionStorage.getItem('ujianku.admin.session');
    const response = await fetch('/admin/ujian/${examWithStudents.id}/berita-acara', {
      headers: { Authorization: 'Bearer ' + token },
    });
    const csp = response.headers.get('content-security-policy') ?? '';
    const html = await response.text();
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:absolute;left:-9999px;width:600px;height:600px';
    frame.src = url;
    document.body.appendChild(frame);
    const loaded = await new Promise((resolve) => {
      frame.addEventListener('load', () => resolve(true), { once: true });
      setTimeout(() => resolve(false), 5000);
    });
    const text = frame.contentDocument?.body?.innerText ?? '';
    frame.remove();
    URL.revokeObjectURL(url);
    return { loaded, title: text.includes('BERITA ACARA') };
  })()`);
  assert(preview.loaded, "pratinjau berita acara dimuat di iframe");
  assert(preview.title, "isi berita acara tampil di pratinjau");
  const cspHeader = await evaluate(`(async () => {
    const response = await fetch('/', { cache: 'no-store' });
    return response.headers.get('content-security-policy') ?? '';
  })()`);
  assert(
    cspHeader.includes("frame-src 'self' blob:"),
    "CSP mengizinkan frame blob untuk pratinjau berita acara",
  );

  if (consoleErrors.length > 0) {
    throw new Error(`Console error terdeteksi: ${consoleErrors.join(" | ")}`);
  }

  console.log("");
  console.log(
    "UI OK — login + 10 halaman, monitor + panel catatan, kartu token, modal, 360px & 1024px.",
  );
}

async function waitForBrowser() {
  const start = Date.now();
  while (Date.now() - start < 25000) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (response.ok) {
        return;
      }
    } catch {
      // Browser still starting.
    }
    await sleep(250);
  }
  throw new Error("Browser headless tidak siap.");
}

main()
  .catch((error) => {
    console.error("");
    console.error(error instanceof Error ? error.stack : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      socket?.close();
    } catch {
      // Ignore.
    }
    browser.kill();
    await sleep(500);
    fs.rmSync(profileDir, { recursive: true, force: true });
  });
