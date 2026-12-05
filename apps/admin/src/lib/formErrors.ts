export type FieldErrors = Record<string, string | undefined>;

/** Moves keyboard focus to the first field that failed client-side validation. */
export function focusFirstError(errors: FieldErrors, idPrefix = ""): void {
  const firstKey = Object.keys(errors).find((key) => Boolean(errors[key]));
  if (!firstKey) {
    return;
  }
  const element = document.getElementById(`${idPrefix}${firstKey}`);
  element?.focus();
}

export function firstError(errors: FieldErrors): string | null {
  const key = Object.keys(errors).find((name) => Boolean(errors[name]));
  return key ? (errors[key] ?? null) : null;
}
