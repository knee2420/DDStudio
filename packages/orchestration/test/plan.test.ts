import { describe, expect, it } from 'vitest';
import { checkPlan, clashes, covers, findOverlaps, PlanError, type Plan } from '../src/index';
import { edit, step, whole, world } from './kit';

const codes = (plan: Plan, options = {}) => checkPlan(plan, options).map(({ code }) => code);

describe('시작하기 전에 계획을 본다', () => {
  it('틀린 계획은 하나도 시작하지 않고 틀린 곳을 모두 알린다', () => {
    const { start, started } = world();
    let issues: string[] = [];
    try {
      start([step('a'), step('a'), step('c', ['none'])]);
    } catch (error) {
      issues = (error as PlanError).issues.map(({ code }) => code);
    }
    expect(issues).toEqual(['duplicate_id', 'unknown_step']);
    expect(started).toEqual([]);
  });

  it('서로 기다리는 것을 길과 함께 알린다', () => {
    const [issue] = checkPlan({ steps: [step('a', ['c']), step('b', ['a']), step('c', ['b']), step('d')] });
    expect(issue).toMatchObject({ code: 'cycle' });
    expect(issue!.message).toBe('서로 기다립니다: a → b → c → a');
    expect(codes({ steps: [step('a', ['a'])] })).toEqual(['cycle']);
  });

  it('한도, 조건, 경로, 저장할 수 없는 값을 본다', () => {
    expect(codes({ limits: { timeMs: 10 }, steps: [step('a', [], { limits: { timeMs: 20 } })] })).toEqual(['over_run_limit']);
    expect(codes({ limits: { spend: { tokens: -1 } }, steps: [] })).toEqual(['bad_limit']);
    expect(codes({ maxRunning: 0, steps: [] })).toEqual(['bad_limit']);
    expect(codes({ steps: [step('a'), step('b', [], { when: { step: 'a', is: 1 } })] })).toEqual(['bad_condition']);
    expect(codes({ steps: [step('a', [], { writes: edit('../밖') })] })).toEqual(['bad_area']);
    expect(codes({ steps: [step('a', [], { input: () => 1 })] })).toEqual(['not_json']);
    expect(codes({ steps: [step('a', [], { writes: edit('글') })] }, { hasWorkspaces: false })).toEqual(['no_workspaces']);
    expect(codes({ steps: [step('a'), step('b')] }, { maxSteps: 1 })).toEqual(['too_many']);
  });

  it('일이 만 개 이어져 있어도 넘치지 않는다', () => {
    const steps = Array.from({ length: 10_000 }, (_, i) => step(`s${i}`, i > 0 ? [`s${i - 1}`] : []));
    expect(codes({ steps: steps.reverse() }, { maxSteps: 10_000 })).toEqual([]);
  });
});

describe('자리', () => {
  it('이름이 앞만 같은 폴더는 다른 자리다', () => {
    expect(covers('글', '글/가/나.md')).toBe(true);
    expect(covers('글', '글감/가.md')).toBe(false);
    expect(covers('', '무엇이든')).toBe(true);
    expect(covers('Docs\\A', 'docs/a/b.md')).toBe(true);
  });

  it('고치기끼리는 함께, 폴더째 옮기는 것은 따로 돈다', () => {
    const claim = (writes: ReturnType<typeof edit | typeof whole>, reads: string[] = []) => ({ reads, writes });
    expect(clashes(claim(edit('글')), claim(edit('글/가')))).toBe(false);
    expect(clashes(claim(whole('글')), claim(edit('글/가')))).toBe(true);
    expect(clashes(claim(edit('글')), claim(whole('글/가')))).toBe(true);
    expect(clashes(claim(whole('글')), claim([], ['글/가']))).toBe(true);
    expect(clashes(claim(whole('글')), claim(whole('그림')))).toBe(false);
  });

  it('시작하기 전에 겹칠 곳을 보여 준다. 차례가 정해진 것은 빼고', () => {
    const steps = [
      step('고침', [], { writes: edit('글/가') }),
      step('다듬기', [], { writes: edit('글') }),
      step('옮기기', [], { writes: whole('글') }),
      step('뒤에', ['고침', '다듬기', '옮기기'], { writes: whole('글') }),
    ];
    expect(findOverlaps({ steps })).toEqual([
      { steps: ['고침', '다듬기'], how: 'merge' },
      { steps: ['고침', '옮기기'], how: 'apart' },
      { steps: ['다듬기', '옮기기'], how: 'apart' },
    ]);
  });
});
