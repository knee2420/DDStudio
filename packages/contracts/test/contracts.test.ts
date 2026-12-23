import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EXAMPLES } from '../dev/examples';
import { AgentClientMethods, AgentHostMethods, Anchor, CONTRACTS, ContractError, parseContract, TaskRequest, type ContractName } from '../src/index';

const names = Object.keys(CONTRACTS) as ContractName[];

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

  it('권한을 적지 않으면 묻기가 기본이다', () => {
    expect(TaskRequest.parse({ taskId: 't', prompt: 'p' }).permission).toBe('ask');
  });

  it('틀린 자리를 알려 준다', () => {
    try {
      parseContract('Anchor', Anchor, { kind: 'text', uri: 'a.md', start: 5, end: 2 });
      expect.unreachable();
    } catch (error) {
      expect((error as ContractError).issues[0]?.path).toBe('end');
    }
  });

  it('쪽 밖으로 나가는 영역을 거부한다', () => {
    const region = { x: 0.8, y: 0, width: 0.5, height: 0.1 };
    expect(Anchor.safeParse({ kind: 'page', uri: 'a.pdf', page: 1, region }).success).toBe(false);
  });

  it('모든 계약과 포트 메서드를 JSON Schema로 바꿀 수 있다', () => {
    const methods = Object.values({ ...AgentClientMethods, ...AgentHostMethods }).flatMap((m) => [m.input, m.output]);
    for (const schema of [...Object.values(CONTRACTS), ...methods]) {
      expect(z.toJSONSchema(schema, { io: 'input' })).toHaveProperty('$schema');
    }
  });
});
