export type FieldErrors = Record<string, string | undefined>;

/**
 * Moves keyboard focus to the first field that failed client-side validation.
 * `idMap` bridges error keys that differ from the DOM id (`window_start` →
 * `ujian-mulai`); keys without an override fall back to `idPrefix + key`.
 */
export function focusFirstError(
  errors: FieldErrors,
  idPrefix = "",
  idMap: Record<string, string> = {},
): void {
  const firstKey = Object.keys(errors).find((key) => Boolean(errors[key]));
  if (!firstKey) {
    return;
  }
  const element = document.getElementById(idMap[firstKey] ?? `${idPrefix}${firstKey}`);
  if (!(element instanceof HTMLElement)) {
    return;
  }
  element.focus();
  element.scrollIntoView?.({ block: "center", behavior: "auto" });
}

export function firstError(errors: FieldErrors): string | null {
  const key = Object.keys(errors).find((name) => Boolean(errors[name]));
  return key ? (errors[key] ?? null) : null;
}
