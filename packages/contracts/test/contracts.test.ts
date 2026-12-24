import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EXAMPLES, type ExampleName } from '../dev/examples';
import { Anchor, CONTRACTS, ContractError, parseContract, Target } from '../src/index';

const names = Object.keys(EXAMPLES) as ExampleName[];

describe('계약', () => {
  it.each(names)('%s: 올바른 예시는 통과하고 틀린 예시는 거부한다', (name) => {
    expect(() => parseContract(name, CONTRACTS[name], EXAMPLES[name].valid)).not.toThrow();
    expect(() => parseContract(name, CONTRACTS[name], EXAMPLES[name].invalid)).toThrow(ContractError);
  });

  it('프로세스를 건너도(JSON) 값이 그대로다', () => {
    for (const name of names) {
      const once = CONTRACTS[name].parse(EXAMPLES[name].valid);
      expect(CONTRACTS[name].parse(JSON.parse(JSON.stringify(once)))).toEqual(once);
    }
  });

  it('없을 수 있는 칸은 적지 않아도 null이 된다', () => {
    expect(Target.parse({ uri: '가.md', label: '가' })).toEqual({ uri: '가.md', sourceId: null, snapshotId: null, anchor: null, label: '가' });
  });

  it('틀린 자리를 알려 준다', () => {
    const outside = { kind: 'page', parts: [{ page: 1, region: { x: 0.8, y: 0, width: 0.5, height: 0.1 } }] };
    expect(() => parseContract('Anchor', Anchor, outside)).toThrow(/parts\.0\.region/);
  });

  it('모든 dto를 JSON Schema로 바꿀 수 있다', () => {
    for (const schema of Object.values(CONTRACTS)) expect(z.toJSONSchema(schema, { io: 'input' })).toHaveProperty('$schema');
  });
});
