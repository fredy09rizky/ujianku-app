import { formatWibCsv } from "@ujianku/shared";
export { buildCsv, csvCell } from "@ujianku/shared";

export function escapeHtml(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function csvHeaders(filename: string): Record<string, string> {
  return {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
  };
}

export function wibOrDash(iso: string | null): string {
  if (!iso) {
    return "-";
  }
  return formatWibCsv(iso);
}

export const MONOCHROME_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
  <rect x="3" y="8" width="30" height="34" rx="7" fill="none" stroke="#111111" stroke-width="2.6"/>
  <circle cx="18" cy="21" r="5.4" fill="none" stroke="#111111" stroke-width="2.6"/>
  <path d="M18 26.4v7.2" stroke="#111111" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M18 30.2h4.4" stroke="#111111" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="38" cy="36" r="3.2" fill="#111111"/>
</svg>`;
