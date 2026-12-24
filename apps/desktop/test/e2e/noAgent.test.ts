import { expect, it } from 'vitest';
import { launchApp } from './app';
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
    expect(app.errors).toEqual([]);
  } finally {
    await app.close();
  }
});
