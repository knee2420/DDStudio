import { expect, it } from 'vitest';
import { DEFAULT_RESTART, nextRestartDelay } from '../src/core/restartPolicy';

const policy = { ...DEFAULT_RESTART, baseDelayMs: 100, maxDelayMs: 300, maxRestarts: 3, windowMs: 1000 };

it('연달아 죽을수록 더 기다리고 한도를 넘으면 멈춘다', () => {
  expect(nextRestartDelay([1000], 1000, policy)).toBe(100);
  expect(nextRestartDelay([900, 1000], 1000, policy)).toBe(200);
  expect(nextRestartDelay([800, 900, 1000], 1000, policy)).toBe(300);
  expect(nextRestartDelay([700, 800, 900, 1000], 1000, policy)).toBeNull();
});

it('오래전에 죽은 것은 세지 않는다', () => {
  expect(nextRestartDelay([1, 2, 3, 5000], 5000, policy)).toBe(100);
});
