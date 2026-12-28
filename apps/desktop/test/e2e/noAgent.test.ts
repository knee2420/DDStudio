import { expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { launchApp, openViewMenu } from './app';
it('에이전트가 아직 없으면 없다고 알린다', async () => {
  const app = await launchApp({ '글.md': '# 글\n' });
  try {
    await app.page.getByRole('treeitem', { name: /글/ }).waitFor();
    await app.page.getByRole('button', { name: 'AI 채팅' }).click();
    const input = app.page.locator('.app-chat textarea.agent-input');
    await input.fill('안녕');
    await input.press('Enter');
    await app.page.locator('.app-chat').getByRole('alert').waitFor();
    await app.page.screenshot({ path: 'out/e2e/chat-no-agent.png' });
    expect(await app.page.locator('.app-chat').getByRole('alert').textContent()).toContain('에이전트');
    // 켜 달라고 하지 않으면 원문을 남기지 않고, 메뉴에도 없다
    await openViewMenu(app.page);
    expect(await app.page.getByRole('menuitem', { name: '에이전트 들여다보기' }).count()).toBe(0);
    expect(existsSync(join(dirname(app.vault), 'data', 'agent-trace'))).toBe(false);
    expect(app.errors).toEqual([]);
  } finally {
    await app.close();
  }
});
