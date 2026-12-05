/**
 * Small CSV helpers shared by the worker (import/export) and the admin SPA
 * (import chunking). Keeping one parser/serialiser avoids the client and server
 * disagreeing about quoting, BOM, or escaping.
 */
export interface CsvParseResult {
  rows: string[][];
}

export function parseCsv(text: string): CsvParseResult {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i] ?? "";
    if (inQuotes) {
      if (char === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    if (char === "\r") {
      continue;
    }
    field += char;
  }
  if (inQuotes) {
    throw new Error("CSV tidak valid: tanda kutip tidak ditutup.");
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return { rows };
}

export function parseTingkat(namaKelas: string): 10 | 11 | 12 | null {
  const upper = namaKelas.trim().toUpperCase();
  if (/^XII(\s|$)/.test(upper)) {
    return 12;
  }
  if (/^XI(\s|$)/.test(upper)) {
    return 11;
  }
  if (/^X(\s|$)/.test(upper)) {
    return 10;
  }
  const numeric = upper.match(/^(10|11|12)(\s|$)/);
  if (numeric) {
    const value = Number(numeric[1]);
    if (value === 10 || value === 11 || value === 12) {
      return value;
    }
  }
  return null;
}

export function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Spreadsheet apps treat a leading =, +, -, @ (or tab/CR) as a formula. The
  // exported data contains teacher/student supplied names, so neutralise it with
  // an apostrophe: Excel renders the value as text and the user sees the name,
  // not a formula error. Import/serialiser paths must use `csvCellRaw` instead:
  // the apostrophe would become part of the stored password.
  const text = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

/** Quotes delimiters/newlines without spreadsheet-injection neutralisation. */
export function csvCellRaw(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function buildCsv(
  header: string[],
  rows: Array<Array<string | number | null>>,
  options: { escapeFormulas?: boolean } = {},
): string {
  const cell = options.escapeFormulas === false ? csvCellRaw : csvCell;
  const lines = [header.map((value) => cell(value)).join(",")];
  for (const row of rows) {
    lines.push(row.map((value) => cell(value)).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}
