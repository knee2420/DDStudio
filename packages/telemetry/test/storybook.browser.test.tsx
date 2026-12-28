import { openBook, runChecks } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it.each(['feature-measure', 'feature-sinks', 'feature-screen'])('%s: 스토리북 시험이 모두 통과한다', async (slug) => {
  const { summary, failures } = await runChecks(App, slug);
  expect(failures).toEqual([]);
  expect(summary).toMatch(/실패 0$/);
});

it('화면에서 시킨 일과 다른 프로세스의 ADK가 한 흐름으로 보인다', async () => {
  close = openBook(App, 'harness');
  await page.getByRole('button', { name: '에이전트에게 시키기' }).click();
  const summary = page.getByTestId('summary');
  await expect.element(summary, { timeout: 15_000 }).toMatchTextContent(/모델\d+ms · 3번/);
  await expect.element(summary).toMatchTextContent(/토큰1650 → 90/);
  await expect.element(summary).toMatchTextContent('원문과 견주기 0.9');
  // 흐름은 하나이고, 맨 위는 화면이 시작한 것이다
  await expect.element(page.getByRole('list', { name: '흐름' }).getByRole('button')).toMatchTextContent('chat.send');
  const rows = page.getByRole('list', { name: '걸린 시간' });
  for (const name of ['agent.task', 'harness.context', 'execute_tool files_find', 'index.search', 'harness.approval']) await expect.element(rows.getByText(name, { exact: true })).toBeVisible();
  await rows.getByText('execute_tool files_find', { exact: true }).click();
  await expect.element(page.getByRole('region', { name: '자세히' })).toMatchTextContent('agent 본체');
  await page.screenshot({ path: '../.vitest/harness.png' });
});

it('이름별 시간 표가 가운데 값과 가장 느린 것을 보인다', async () => {
  close = openBook(App, 'baseline');
  await expect.element(page.getByRole('row', { name: /document\.open\.render/ })).toMatchTextContent(/20.*900ms/);
});

it('편집기로 문서를 열고 글자를 넣으며 길이별로 잰다', { timeout: 60_000 }, async () => {
  close = openBook(App, 'editor');
  await page.getByLabelText('길이', { exact: true }).selectOptions('quick');
  await page.getByRole('button', { name: '재기', exact: true }).click();
  await expect.element(page.getByRole('button', { name: '그만두기' })).toBeVisible();
  const opening = page.getByRole('table', { name: '문서 열기' });
  await expect.element(opening, { timeout: 45_000 }).toBeVisible();
  // 0이 아닌 시간이 두 길이 모두에 있어야 한다. 이름이 바뀌거나 이벤트가 사라지면 0이 된다
  const measured = /[1-9][\d,.]*ms.*[1-9][\d,.]*ms/;
  for (const name of ['markdown.parse', 'editor.mount', 'react.render']) await expect.element(opening.getByRole('row', { name: new RegExp(name) })).toMatchTextContent(measured);
  const typing = page.getByRole('table', { name: '글자 하나 넣기' });
  for (const name of ['editor.update', 'markdown.serialize']) await expect.element(typing.getByRole('row', { name: new RegExp(name) })).toMatchTextContent(measured);
  // 글자 하나에 글자 수 칸은 한 번만 다시 그린다. 두 번이면 재는 화면이 두 번 그려지는 것이다
  await expect.element(page.getByText(/글자 수 1번\(/).nth(1)).toBeVisible();
  await page.screenshot({ path: '../.vitest/editor.png' });
});

it('재는 도중에 그만두면 결과 없이 편집기를 치운다', { timeout: 30_000 }, async () => {
  close = openBook(App, 'editor');
  await page.getByRole('button', { name: '재기', exact: true }).click();
  await page.getByRole('button', { name: '그만두기' }).click();
  await expect.element(page.getByText(/그만두었습니다/), { timeout: 15_000 }).toBeVisible();
  expect(document.querySelector('.tm-stage .tiptap')).toBeNull();
  expect(document.querySelector('.tm-report')).toBeNull();
});

it('앱이 남긴 파일들을 넣으면 흩어진 기록이 한 흐름으로 이어지고, 조건으로 거른다', async () => {
  close = openBook(App, 'records');
  const span = (name: string, spanId: string, parentId: string | null, traceId: string, commit: string, status = 'ok') =>
    JSON.stringify({ kind: 'span', service: 'window', scope: 'telemetry', name, at: 1000, durationMs: 20, traceId, spanId, parentId, status, error: null, attributes: { commit, build: 'dev' }, events: [] });
  const failed = span('files.read', 'b', 'a', 't1', 'aaa', 'error');
  const file = (name: string, ...lines: string[]) => new File([lines.join('\n')], name);
  await page.getByLabelText('파일').upload([
    file('records.jsonl', span('editor.open', 'a', null, 't1', 'aaa'), '{"깨진'),
    file('records.jsonl.1', failed),
    // errors 폴더에도 같은 줄이 있다
    file('errors.jsonl', failed, span('editor.open', 'c', null, 't2', 'bbb')),
  ]);
  await expect.element(page.getByText(/기록 3개.*읽지 못한 줄 1개/)).toBeVisible();
  const rows = page.getByRole('list', { name: '걸린 시간' });
  await page.getByLabelText('조건').selectOptions('aaa · 개발 서버 (2)');
  await expect.element(page.getByText(/기록 2개/)).toBeVisible();
  for (const name of ['editor.open', 'files.read']) await expect.element(rows.getByText(name, { exact: true })).toBeVisible();
});
