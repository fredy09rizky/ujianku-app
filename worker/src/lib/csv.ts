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
