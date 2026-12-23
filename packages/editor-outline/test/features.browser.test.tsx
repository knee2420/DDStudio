import { runChecks } from 'dev-book/testing';
import { expect, it } from 'vitest';
import { App } from '../dev/App';

// 스토리북에서 사람이 누르는 시험을 그대로 돌린다
for (const path of Object.keys(import.meta.glob('../dev/pages/feature-*.page.tsx'))) {
  const slug = path.replace(/^.*\/|\.page\.tsx$/g, '');
  it(`${slug}: 스토리북 시험이 모두 통과한다`, async () => {
    const { summary, failures } = await runChecks(App, slug);
    expect(failures).toEqual([]);
    expect(summary).toMatch(/실패 0$/);
  });
}
