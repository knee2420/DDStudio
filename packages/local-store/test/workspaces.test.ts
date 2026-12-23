import { expect, it } from 'vitest';
import { useTempStore } from './tempStore';

const temp = useTempStore();

it('배치와 최근 문서를 따로 저장하고, 다시 열어도 남아 있다', async () => {
  const dir = await temp.createDir();
  const first = await temp.open(dir);
  expect(await first.workspaces.get('w1')).toBeNull();
  await first.workspaces.saveRecentDocuments('w1', ['b.md', '문서/a.md']);
  expect(await first.workspaces.get('w1')).toMatchObject({ layoutJson: null, recentDocuments: ['b.md', '문서/a.md'] });
  await first.workspaces.saveLayout('w1', '{"v":1}');
  await first.workspaces.saveLayout('w1', '{"v":2}');
  await first.workspaces.saveLayout('w2', '{}');
  await first.close();

  const { workspaces } = await temp.open(dir);
  expect(await workspaces.get('w1')).toMatchObject({ workspaceId: 'w1', layoutJson: '{"v":2}', recentDocuments: ['b.md', '문서/a.md'] });
  expect(await workspaces.get('w2')).toMatchObject({ recentDocuments: [] });
});

it('제목을 바꿔도 목록 순서는 그대로다', async () => {
  const { conversations } = await temp.open(await temp.createDir());
  await conversations.createSession({ id: 's1', title: 'a' });
  const [before] = await conversations.listSessions();
  expect(await conversations.renameSession('s1', '새 제목')).toBe(true);
  expect(await conversations.listSessions()).toEqual([{ ...before, title: '새 제목' }]);
  expect(await conversations.renameSession('none', 'x')).toBe(false);
});
