import assert from "node:assert/strict";
import {
  buildCsv,
  clientEventSchema,
  formatWibCsv,
  formatWibHuman,
  heartbeatSchema,
  isoToWibInput,
  parseCsv,
  tokenSchema,
  wibInputToIso,
} from "../../packages/shared/src";
import {
  formatRemaining,
  formatWibOrDash,
  formatWibLabel,
  sessionStatusLabel,
} from "../../apps/mobile/src/lib/format";
import {
  classifyWindow,
  FLOATING_BLOCK_MS,
  FLOATING_STRIKE_MS,
} from "../../apps/mobile/src/lib/windowGuard";

function check(name: string, fn: () => void): void {
  fn();
  console.log(`- ${name}`);
}

check("token dinormalisasi ke huruf besar dan divalidasi", () => {
  assert.equal(tokenSchema.parse("abcdef"), "ABCDEF");
  assert.equal(tokenSchema.safeParse("ABCDE0").success, false);
});

check("konversi WIB dua arah", () => {
  const iso = wibInputToIso("2026-12-05T07:15");
  assert.equal(iso, "2026-12-05T00:15:00.000Z");
  assert.equal(isoToWibInput(iso), "2026-12-05T07:15");
  assert.equal(formatWibHuman(iso), "5 Des 2026, 07.15");
  assert.equal(formatWibCsv(iso), "2026-12-05 07:15:00");
});

check("parser CSV menangani kutip, koma, dan CRLF", () => {
  const parsed = parseCsv('\uFEFFusername,password\r\n"a,b","-rahasia,123"\r\n');
  assert.deepEqual(parsed.rows, [
    ["username", "password"],
    ["a,b", "-rahasia,123"],
  ]);
});

check("serializer ekspor menetralkan formula, serializer impor tidak", () => {
  const exported = buildCsv(["username", "password"], [["=cmd", "-rahasia123"]]);
  assert.equal(exported.includes("'=cmd"), true);
  assert.equal(exported.includes("'-rahasia123"), true);
  const raw = buildCsv(["username", "password"], [["=cmd", "-rahasia123"]], {
    escapeFormulas: false,
  });
  assert.equal(raw.includes("'=cmd"), false);
  assert.equal(raw.includes("-rahasia123"), true);
  const roundTrip = parseCsv(raw);
  assert.deepEqual(roundTrip.rows[1], ["=cmd", "-rahasia123"]);
});

check("event klien menerima id idempotensi dan heartbeat dibatasi 50", () => {
  const event = clientEventSchema.parse({ id: "12345678-abcd", type: "EXIT_FORCED" });
  assert.equal(event.id, "12345678-abcd");
  const events = Array.from({ length: 51 }, () => ({ type: "EXIT_FORCED" as const }));
  const parsed = heartbeatSchema.safeParse({
    sesi_id: "sesi-12345678",
    events,
    client_time: new Date().toISOString(),
  });
  assert.equal(parsed.success, false);
});

check("format mobile", () => {
  assert.equal(formatRemaining(0), "00:00");
  assert.equal(formatRemaining(65), "01:05");
  assert.equal(formatRemaining(3661), "1:01:01");
  assert.equal(formatWibOrDash(null), "-");
  assert.equal(formatWibLabel("2026-12-05T00:15:00.000Z"), "5 Des 2026, 07.15 WIB");
  assert.equal(sessionStatusLabel("WAKTU_HABIS"), "Waktu habis");
});

check("classifier layar: SPLIT, FLOATING, SAFE, exempt, app tidak aktif", () => {
  const noCall = { inCall: false, lastCallAt: 0 };
  const safe = { multiWindow: false, pip: false, focused: true, resumed: true, ...noCall };
  const split = { multiWindow: true, pip: false, focused: true, resumed: true, ...noCall };
  const pip = { multiWindow: false, pip: true, focused: true, resumed: true, ...noCall };
  const floating = { multiWindow: false, pip: false, focused: false, resumed: true, ...noCall };
  // An incoming call takes the focus, but it is never treated as cheating.
  const call = { multiWindow: false, pip: false, focused: false, resumed: true, inCall: true, lastCallAt: 1 };
  assert.equal(classifyWindow(safe, { appActive: true, exempt: false }), "SAFE");
  assert.equal(classifyWindow(split, { appActive: true, exempt: false }), "SPLIT");
  // Picture-in-picture counts as a split screen: the exam lost the full screen.
  assert.equal(classifyWindow(pip, { appActive: true, exempt: false }), "SPLIT");
  assert.equal(classifyWindow(floating, { appActive: true, exempt: false }), "FLOATING");
  // A sanctioned prompt/detour must never become a floating strike.
  assert.equal(classifyWindow(floating, { appActive: true, exempt: true }), "SAFE");
  assert.equal(classifyWindow(call, { appActive: true, exempt: false }), "SAFE");
  // An app that is not active has no visible exam screen to guard.
  assert.equal(classifyWindow(floating, { appActive: false, exempt: false }), "SAFE");
  // A window that was never resumed (e.g. mid-transition) is not floating.
  assert.equal(
    classifyWindow({ ...floating, resumed: false }, { appActive: true, exempt: false }),
    "SAFE",
  );
  assert.equal(FLOATING_BLOCK_MS, 1200);
  assert.equal(FLOATING_STRIKE_MS, 10_000);
});

console.log("LOGIC OK — skema token/CSV/WIB/event/mobile lulus.");
