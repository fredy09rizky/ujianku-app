let offsetMs = 0;

export function syncServerTime(serverTime: string | null | undefined): void {
  if (!serverTime) {
    return;
  }
  const parsed = Date.parse(serverTime);
  if (!Number.isNaN(parsed)) {
    offsetMs = parsed - Date.now();
  }
}

export function serverNowMs(): number {
  return Date.now() + offsetMs;
}

export function serverOffsetSeconds(): number {
  return Math.round(offsetMs / 1000);
}

export function resetServerTime(): void {
  offsetMs = 0;
}
