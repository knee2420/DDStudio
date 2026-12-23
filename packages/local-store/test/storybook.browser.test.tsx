import '../dev/styles.css';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';
import { sandbox } from '../dev/sandboxClient';

// 화면 → /api/store → 임시 폴더의 실제 SQLite까지 이어서 검사한다
describe('local-store Sandbox 콘솔', () => {
  let root: Root;

  const open = (hash: string) => {
    window.location.hash = hash;
    const host = document.createElement('div');
    host.style.height = '850px';
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(<App />);
  };

  beforeEach(async () => {
    await sandbox.reset();
  });

  afterEach(() => {
    root.unmount();
    document.body.innerHTML = '';
  });

  it('샘플을 추가하고 지우면 실제 DB에 반영된다', async () => {
    open('#/inspector');
    await expect.element(page.getByTestId('overview')).toMatchTextContent(/journal: wal/);
    await page.getByRole('button', { name: '샘플 대화 추가' }).click();
    await expect.element(page.getByRole('button', { name: 'sessions (1)' })).toBeVisible();
    expect((await sandbox.overview()).rowCounts).toMatchObject({ sessions: 1, messages: 2 });

    await page.getByRole('button', { name: 'messages (2)' }).click();
    await expect.element(page.getByTestId('rows')).toMatchTextContent(/반갑습니다/);

    await page.getByRole('button', { name: 'sessions (1)' }).click();
    await page.getByRole('button', { name: '삭제', exact: true }).click();
    await expect.element(page.getByRole('button', { name: 'messages (0)' })).toBeVisible();
    expect((await sandbox.overview()).rowCounts).toMatchObject({ sessions: 0, messages: 0 });
  });

  it('작업을 선점한 채 앱이 다시 시작되면 대기로 돌아오고, 다시 선점해 끝낼 수 있다', async () => {
    open('#/task-queue');
    const tasks = page.getByTestId('tasks');
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();

    await click('작업 추가');
    await expect.element(tasks).toMatchTextContent('queued');
    await click('다음 작업 선점');
    await expect.element(tasks).toMatchTextContent('running');
    await click('앱 재시작 흉내');
    await expect.element(tasks).toMatchTextContent('#1 interrupted');
    await click('다음 작업 선점');
    await expect.element(tasks).toMatchTextContent('#2 running');
    await click('완료');
    await expect.element(tasks).toMatchTextContent('#2 succeeded');
    expect((await sandbox.queue()).tasks).toMatchObject([{ status: 'succeeded', attempts: 2 }]);
  });

  it('마이그레이션이 성공하면 열이 늘고, 실패하면 그대로다', async () => {
    open('#/migration-lab');
    const after = page.getByRole('region', { name: '실행 후' });
    await page.getByRole('button', { name: '정상 업그레이드' }).click();
    await expect.element(page.getByTestId('lab-result')).toMatchTextContent(/성공/);
    await expect.element(after).toMatchTextContent(/pinned/);

    await page.getByRole('button', { name: '중간에 실패' }).click();
    await expect.element(page.getByTestId('lab-result')).toMatchTextContent(/MIGRATION_FAILED/);
    await expect.element(after).not.toMatchTextContent(/pinned/);
    await expect.element(after).toMatchTextContent(/세션 2개 · 메시지 2개/);
  });
});
