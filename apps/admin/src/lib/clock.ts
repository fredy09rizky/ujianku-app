import { useSyncExternalStore } from "react";

/**
 * One shared 1-second clock for the whole page.
 *
 * The monitor used to keep `nowTick` in page state, which re-rendered every
 * student card once per second. Subscribing only the small countdown element
 * keeps the page stable and limits the work to the text that actually changes.
 */
const listeners = new Set<() => void>();
let nowSecond = Math.floor(Date.now() / 1000);
let timer: number | null = null;

function tick(): void {
  nowSecond = Math.floor(Date.now() / 1000);
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === null) {
    timer = window.setInterval(tick, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

function getSnapshot(): number {
  return nowSecond;
}

/** Current time in ms, updated at most once per second. */
export function useNowMs(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot) * 1000;
}
