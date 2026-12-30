import { AsyncLocalStorage } from 'node:async_hooks';

/** 도구 하나가 도는 동안 안쪽에서 쓴 것. 이름마다 더한다 */
type Tally = Map<string, number>;
const running = new AsyncLocalStorage<Tally>();

/** 이 일이 도는 동안 `addToTool`로 더한 것을 `tally`에 모은다 */
export const tallyTool = <T>(tally: Tally, work: () => T): T => running.run(tally, work);

/** 지금 도는 도구에 더한다. 도구 밖에서 부르면 아무 일도 없다. 도구 하나가 수십 번 하는 일을 한 줄로 남기려는 것이다 */
export function addToTool(amounts: Readonly<Record<string, number>>): void {
  const tally = running.getStore();
  if (!tally) return;
  for (const [name, amount] of Object.entries(amounts)) tally.set(name, (tally.get(name) ?? 0) + amount);
}
