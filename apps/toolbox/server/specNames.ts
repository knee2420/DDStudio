interface Line {
  text: string;
  children?: Line[];
}

const FULL = /`((?:command|event|contract)\.[\w.]*\w)`/g;
const SHORT = /`([a-z]\w*(?:\.\w+)*)`/g;
const SIDE = /^`(contract\.\w+\.)`/;

/**
 * 스펙 아웃라인에서 command · event · contract의 이름을 모은다.
 * 「`contract.agent.` 9개」처럼 앞머리만 적은 줄이 있으면, contract는 그 아래 적힌 것만 지금 이름으로 본다.
 */
export function readSpecNames(roots: Line[]): string[] {
  const names = new Set<string>();
  const contracts = new Set<string>();

  const walk = (line: Line, prefix: string | null) => {
    const side = SIDE.exec(line.text)?.[1] ?? prefix;
    for (const [, name] of line.text.matchAll(FULL)) names.add(name!);
    // 짧은 이름은 콜론 앞이나 뒤의 목록에만 있다. `taskId`처럼 담긴 값의 이름은 두 단계 아래에 있다
    if (side && side === prefix) {
      for (const [, name] of line.text.matchAll(SHORT)) {
        contracts.add(name!.startsWith('contract.') ? name! : side + name);
      }
    }
    // 앞머리 줄의 바로 아래까지만 목록으로 읽는다
    for (const child of line.children ?? []) walk(child, side && side !== prefix ? side : null);
  };
  for (const root of roots) if (!root.text.startsWith('history')) walk(root, null);

  const current = contracts.size > 0 ? [...[...names].filter((name) => !name.startsWith('contract.')), ...contracts] : [...names];
  return [...new Set(current)].sort();
}
