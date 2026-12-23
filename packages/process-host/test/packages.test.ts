import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PACKAGE_CHECKS } from '../dev/packageChecks';
import { PACKAGES } from '../dev/packageInfo';
import { runScenario } from '../dev/scenarioKit';

const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as Record<'dependencies' | 'devDependencies', Record<string, string>>;

it('목록의 쓰임과 버전이 실제 설치와 같고, 모두 시험이 있다', () => {
  for (const p of PACKAGES) {
    if (p.use !== 'builtin') expect(manifest[p.use === 'core' ? 'dependencies' : 'devDependencies'][p.name], p.name).toBe(p.version);
    expect(PACKAGE_CHECKS.some((c) => c.package === p.id), p.name).toBe(true);
  }
  // 앱에 들어가는 외부 패키지는 빠짐없이 목록에 있다
  expect(PACKAGES.filter((p) => p.use === 'core').map((p) => p.name).sort()).toEqual(Object.keys(manifest.dependencies).sort());
});

describe('패키지 시험 (스토리북과 같은 목록)', () => {
  it.each(PACKAGE_CHECKS)('$package: $title', async (scenario) => {
    const { checks } = await runScenario(scenario);
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.filter((check) => !check.pass)).toEqual([]);
    // 바쁜 컴퓨터에서는 Windows의 사용량 조회가 몇 초씩 걸린다
  }, 40_000);
});
