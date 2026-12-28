import { runChecks } from 'dev-book/testing';
import { expect, it } from 'vitest';
import { App } from '../dev/App';

it('스토리북 시험이 모두 통과한다', async () => {
  const { summary, failures } = await runChecks(App, 'links');
  expect(failures).toEqual([]);
  expect(summary).toMatch(/실패 0$/);
});
