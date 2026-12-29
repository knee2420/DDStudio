import { StrictMode, Suspense, use, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test } from 'vitest';
import { contribViewExtensions, EditorView } from '../src/react';
import { sampleServices } from '../dev/sampleServices';

const long = Array.from({ length: 150 }, (_, n) => `## 절 ${n}\n\n**굵은** 글과 [링크](a.md)\n`).join('\n');

/** 편집기를 만들고 붙인 횟수 */
function counter() {
  const counts = { create: 0, mount: 0 };
  const measure = <T,>(name: string, work: () => T): T => {
    if (name === 'editor.create') counts.create += 1;
    if (name === 'editor.mount') counts.mount += 1;
    return work();
  };
  return { counts, measure };
}
function root() {
  const container = document.body.appendChild(document.createElement('div'));
  const made = createRoot(container);
  onTestFinished(() => (made.unmount(), container.remove()));
  return made;
}

test('불러온 뒤 그리는 도중에 다른 일이 끼어들어도 편집기는 한 번만 만든다', async () => {
  const { counts, measure } = counter();
  const extensions = contribViewExtensions(sampleServices());
  let loaded!: () => void;
  const loading = new Promise<void>((resolve) => (loaded = resolve));
  let bump!: (count: number) => void;
  let drawn = 0;
  const Loading = () => (use(loading), null);
  /** 편집기 뒤에 그릴 것이 더 남아 있어야 React가 도중에 쉰다 */
  const Slow = () => {
    const until = performance.now() + 8;
    while (performance.now() < until);
    drawn += 1;
    return null;
  };
  function Count() {
    const [count, setCount] = useState(0);
    bump = setCount;
    return <i>{count}</i>;
  }
  root().render(<><Count /><Suspense fallback={<p>여는 중</p>}><Loading /><EditorView markdown={long} extensions={extensions} measure={measure} />{Array.from({ length: 12 }, (_, n) => <Slow key={n} />)}</Suspense></>);
  await expect.poll(() => document.body.textContent).toContain('여는 중');
  await new Promise((resolve) => setTimeout(resolve, 400));
  counts.create = 0;
  drawn = 0;
  loaded();
  // 그리기 시작한 뒤, 화면에 놓이기 전에 다른 일이 세 번 온다
  for (let turn = 1; turn <= 3; turn += 1) {
    await expect.poll(() => drawn, { interval: 1 }).toBeGreaterThan(0);
    drawn = 0;
    bump(turn);
  }
  await expect.poll(() => document.querySelector('.bn-editor'), { timeout: 10_000 }).not.toBeNull();
  expect(counts).toEqual({ create: 1, mount: 1 });
});

test('가렸다가 다시 보여도, StrictMode에서도 한 번만 만든다', async () => {
  const { counts, measure } = counter();
  const extensions = contribViewExtensions(sampleServices());
  let wait!: (promise: Promise<void> | null) => void;
  function Gate() {
    const [promise, setPromise] = useState<Promise<void> | null>(null);
    wait = setPromise;
    if (promise) use(promise);
    return null;
  }
  root().render(<StrictMode><Suspense fallback={<p>기다리는 중</p>}><EditorView markdown="글" extensions={extensions} measure={measure} /><Gate /></Suspense></StrictMode>);
  await expect.poll(() => document.querySelector('.bn-editor')).not.toBeNull();
  let done!: () => void;
  wait(new Promise((resolve) => (done = resolve)));
  await expect.poll(() => document.body.textContent).toContain('기다리는 중');
  done();
  await expect.poll(() => document.body.textContent).not.toContain('기다리는 중');
  expect(counts.create).toBe(1);
});
