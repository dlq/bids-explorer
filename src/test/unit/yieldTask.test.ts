import { test } from 'node:test';
import { yieldTask } from '../../core/yieldTask';

void test('yields with browser timers when setImmediate is unavailable', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'setImmediate')!;
  Object.defineProperty(globalThis, 'setImmediate', { ...original, value: undefined });
  try {
    await yieldTask();
  } finally {
    Object.defineProperty(globalThis, 'setImmediate', original);
  }
});
