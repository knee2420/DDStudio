import { describe, expect, it } from 'vitest';
import { runScenario } from '../dev/scenarioKit';
import { SCENARIOS } from '../dev/scenarios';

describe('사고 대응 시험 (스토리북과 같은 목록)', () => {
  it.each(SCENARIOS)('$role: $title', async (scenario) => {
    const { checks } = await runScenario(scenario);
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.filter((check) => !check.pass)).toEqual([]);
  });
});
