import { runChecks } from 'dev-book/testing';
import { expect, it } from 'vitest';
import { App } from '../dev/App';

it('AI 계정 잇기: 스토리북 시험이 모두 통과한다', async () => {
  const { summary, failures } = await runChecks(App, 'acp-account');
  expect(failures).toEqual([]);
  expect(summary).toMatch(/실패 0$/);
});
