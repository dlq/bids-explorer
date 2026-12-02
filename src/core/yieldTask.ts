/** Yield to pending I/O and cancellation in Node and to browser tasks on the web. */
export function yieldTask(): Promise<void> {
  return new Promise((resolve) => (globalThis.setImmediate ?? globalThis.setTimeout)(resolve));
}
