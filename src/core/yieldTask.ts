/** Yield to pending I/O and cancellation in Node and to browser tasks on the web. */
export function yieldTask(): Promise<void> {
  const timers = globalThis as typeof globalThis & {
    setImmediate?: (callback: () => void) => unknown;
  };
  return new Promise((resolve) => (timers.setImmediate ?? timers.setTimeout)(resolve));
}
