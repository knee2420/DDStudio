interface Placed {
  name: string;
  before?: string | readonly string[];
  after?: string | readonly string[];
}

export const names = (value: string | readonly string[] | undefined): string[] => (value === undefined ? [] : typeof value === 'string' ? [value] : [...value]);

/**
 * 자리를 적지 않은 단계는 더한 순서대로 서고, 자리를 적은 단계는 가리킨 단계의 바로 옆에 끼어든다.
 * 같은 곳을 가리킨 것끼리는 더한 순서를 지킨다
 */
export function orderStages<S extends Placed>(pipeline: string, stages: readonly S[]): S[] {
  const known = new Set(stages.map((stage) => stage.name));
  for (const stage of stages) {
    for (const target of [...names(stage.before), ...names(stage.after)]) {
      if (!known.has(target)) throw new Error(`${pipeline}: 「${stage.name}」이(가) 가리키는 단계 「${target}」이(가) 없습니다`);
    }
  }
  const isFree = (stage: S) => names(stage.before).length + names(stage.after).length === 0;
  const line = stages.filter(isFree);
  let waiting = stages.filter((stage) => !isFree(stage));
  const indexOf = (name: string) => line.findIndex((stage) => stage.name === name);

  while (waiting.length > 0) {
    // 가리킨 단계가 모두 자리를 잡은 것부터 끼운다
    const ready = waiting.find((stage) => [...names(stage.before), ...names(stage.after)].every((target) => indexOf(target) >= 0));
    if (!ready) throw new Error(`${pipeline}: 서로를 가리켜 순서를 정할 수 없습니다: ${waiting.map((stage) => stage.name).join(', ')}`);
    const [before, after] = [names(ready.before), names(ready.after)];
    const earliest = Math.max(-1, ...after.map(indexOf)) + 1;
    const latest = Math.min(line.length, ...before.map(indexOf));
    if (earliest > latest) throw new Error(`${pipeline}: 「${ready.name}」을(를) 둘 자리가 없습니다. ${after.join(', ')} 뒤이면서 ${before.join(', ')} 앞일 수 없습니다`);
    let at = latest;
    if (before.length === 0) {
      const anchor = line[earliest - 1]!.name;
      at = earliest;
      // 같은 단계의 뒤에 먼저 끼어든 것이 있으면 그 뒤에 선다
      while (at < line.length && names(line[at]!.after).includes(anchor)) at += 1;
    }
    line.splice(at, 0, ready);
    waiting = waiting.filter((stage) => stage !== ready);
  }
  return line;
}
