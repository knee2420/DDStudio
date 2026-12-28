import { runChecks } from 'dev-book/testing';
import { expect, it } from 'vitest';
import { App } from '../dev/App';

it.each(['plans', 'vaults', 'models', 'split', 'downgrade', 'team', 'offline'])('%s: 스토리북 시험이 모두 통과한다', async (slug) => {
  const { summary, failures } = await runChecks(App, slug);
  expect(failures).toEqual([]);
  expect(summary).toMatch(/실패 0$/);
});
