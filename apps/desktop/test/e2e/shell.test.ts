import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchApp, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => void (app = await launchApp({ '가.md': '# 가' })));
afterAll(() => app?.close());

it('창이 뜨고, 화면은 정해 둔 문으로만 본체를 부른다', async () => {
  await app.page.waitForSelector('#root > *');
  expect(await app.page.evaluate(() => [typeof (globalThis as any).require, typeof (globalThis as any).process, Object.keys((globalThis as any).ddstudio)])).toEqual(['undefined', 'undefined', ['send', 'onMessage']]);
  const answer = await app.page.evaluate(
    () =>
      new Promise((resolve) => {
        const { ddstudio } = globalThis as any;
        ddstudio.onMessage((envelope: any) => envelope.message.id === 'e2e' && resolve(envelope.message.output));
        ddstudio.send({ peer: 'workbench', message: { type: 'request', id: 'e2e', name: 'workbench.workspace.get', input: {} } });
      }),
  );
  expect(answer).toMatchObject({ workspace: { name: '작업 폴더' }, recent: [{ name: '작업 폴더' }] });
  expect(JSON.stringify(answer)).not.toContain('dd-e2e-');
  expect(app.errors).toEqual([]);
});
