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

console.log("LOGIC OK — skema token/CSV/WIB/event/mobile lulus.");
