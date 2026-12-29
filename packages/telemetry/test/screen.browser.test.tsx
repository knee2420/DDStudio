import { afterEach, expect, it } from 'vitest';
import { observeBrowser, observeFrames } from '../src/browser';
import { createMemorySink, createTelemetry, redact, type MetricRecord } from '../src/index';
import { wait } from './helpers';

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));
const setup = () => {
  const memory = createMemorySink();
  const telemetry = createTelemetry({ service: 'window', sinks: [memory], process: [redact()] });
  const metrics = (name: string) => memory.getRecords().filter((record): record is MetricRecord => record.kind === 'metric' && record.name === name);
  return { telemetry, metrics };
};
function holdTheScreen(ms: number) {
  const end = performance.now() + ms;
  while (performance.now() < end);
}

it('길게 멈춰도 한 번만, 멈춘 때에 남고, 어느 코드였는지 가려지지 않는다', { timeout: 20_000 }, async () => {
  const { telemetry, metrics } = setup();
  await wait(300);
  const from = Date.now();
  stops.push(observeBrowser(telemetry));
  const at: number[] = [];
  const button = document.body.appendChild(document.createElement('button'));
  button.addEventListener('click', () => (at.push(Date.now()), holdTheScreen(900)));
  for (let i = 0; i < 3; i += 1) {
    setTimeout(() => button.click());
    await wait(1100);
  }
  await wait(800);
  button.remove();
  const own = metrics('web.long_task').filter((record) => record.at >= from - 5 && record.value >= 850).sort((a, b) => a.at - b.at);
  expect(own).toHaveLength(3);
  own.forEach((record, index) => expect(Math.abs(record.at - at[index]!)).toBeLessThan(120));
  // 멈춘 시간의 합이 지난 시간보다 클 수 없다
  expect(own.reduce((sum, { value }) => sum + value, 0)).toBeLessThan(Date.now() - from);
  // 화면이 처음 뜬 직후의 것은 브라우저가 어느 코드였는지 알려 주지 않을 때가 있다
  for (const { attributes } of own.slice(1)) expect(attributes).toMatchObject({ from: 'frame', script_ms: expect.any(Number) });
  expect(JSON.stringify(own)).toMatch(/holdTheScreen|screen\.browser|BUTTON|Timer|setTimeout/i);
  expect(JSON.stringify(own)).not.toMatch(/<메일>|<주소>|<경로>|localhost/);
});

it('멈췄을 때 커서 밑에 있던 것의 종류를 남긴다. 바깥이면 비운다', async () => {
  const { telemetry, metrics } = setup();
  stops.push(observeBrowser(telemetry, { pointedAttribute: 'data-kind' }));
  const box = document.body.appendChild(document.createElement('div'));
  box.dataset['kind'] = 'table';
  const cell = box.appendChild(document.createElement('button'));
  const stall = async (target: Element, ms: number) => {
    target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    setTimeout(() => holdTheScreen(ms));
    await wait(ms + 700);
  };
  await stall(cell, 300);
  await stall(document.body, 400);
  box.remove();
  const near = (ms: number) => metrics('web.long_task').find(({ value }) => value >= ms && value < ms + 90);
  expect(near(300)!.attributes).toMatchObject({ pointed: 'table' });
  expect(near(400)!.attributes['pointed']).toBeUndefined();
});

it('가만히 있으면 재지 않고, 쓰는 동안만 잰다', async () => {
  const { telemetry, metrics } = setup();
  const original = window.requestAnimationFrame;
  let asked = 0;
  window.requestAnimationFrame = (callback) => ((asked += 1), original(callback));
  stops.push(() => { window.requestAnimationFrame = original; }, observeFrames(telemetry, { idleMs: 200 }));
  await wait(400);
  expect(asked).toBe(0);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
  await wait(500);
  const during = asked;
  expect(during).toBeGreaterThan(3);
  await wait(400);
  expect(asked).toBe(during);
  const [frames] = metrics('render.frame_ms');
  expect(frames!.window!.count).toBeGreaterThan(2);
  expect(metrics('render.fps')).toHaveLength(1);
});
