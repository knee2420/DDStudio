import { expect, it } from 'vitest';
import { runScenario, type Scenario } from '../dev/scenarioKit';

export const runList = (scenarios: Scenario[]) =>
  it.each(scenarios)('$role: $title', async (scenario) => {
    const { checks } = await runScenario(scenario);
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.filter((check) => !check.pass)).toEqual([]);
  });
