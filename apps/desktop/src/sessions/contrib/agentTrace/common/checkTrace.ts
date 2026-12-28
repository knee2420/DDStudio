import type { TraceEntry } from '../../../../platform/agentTrace/common/agentTrace';
import { readTurns, type ModelCall, type Round, type ToolRun, type Turn } from './readRounds';

/** ok는 맞음, bad는 우리 쪽이 잘못 이은 것, warn은 모델이 규칙대로 하지 않은 것, none은 이번에는 볼 것이 없었던 것 */
export type Verdict = 'ok' | 'bad' | 'warn' | 'none';
export interface Check {
  id: string;
  group: '규칙 팩' | '생각하고 해 보기' | '스스로 확인하기' | '끝';
  title: string;
  verdict: Verdict;
  /** 어긋난 곳. 맞으면 무엇을 보았는지 */
  details: string[];
}
interface Context {
  entries: readonly TraceEntry[];
  turns: readonly Turn[];
  /** 끝까지 가지 못한 까닭이 따로 있다. 이때 비어 있는 것은 잘못이 아니다 */
  cutShort: boolean;
}
interface Rule {
  id: string;
  group: Check['group'];
  title: string;
  /** 어긋났을 때 */
  otherwise: 'bad' | 'warn';
  check(context: Context): { wrong: string[]; seen: string | null };
}

/** 도구 이름의 점은 보내는 곳마다 다르게 바뀐다 */
export const plainName = (name: string): string => name.replace(/^mcp__[^_]+__/, '').replace(/[^A-Za-z0-9_-]/g, '_');
const isSame = (a: string, b: string) => plainName(a) === plainName(b);
const nameOf = ({ start }: Turn) => `${start.recipe === 'helper' ? '보조' : '맨 위'} ${start.turn}번째`;
const at = (turn: Turn, round: number) => `${nameOf(turn)} · ${round + 1}바퀴`;
const eachRound = (turns: readonly Turn[]) => turns.flatMap((turn) => turn.rounds.map((round, index) => ({ turn, round, index, where: at(turn, index) })));
const firstLine = (text: string) => text.trim().split('\n', 1)[0]!.slice(0, 60);
/** ACP는 저쪽 프로그램이 안에서 앞 말을 기억한다. 우리는 첫 부탁에만 지시문을 싣는다 */
const keepsOwnMemory = (round: Round) => round.sent.channel === 'acp';

/** 실행했는데 부른 기록이 없는 것. 오간 것을 빠뜨리고 모았다는 뜻이다 */
const unasked = (turn: Turn): ToolRun[] => {
  const asked = new Set(pairRuns(turn).map(({ run }) => run));
  return turn.tools.filter((run) => !asked.has(run));
};
/** 모델이 부른 것마다 우리가 실행한 것을 찾는다. 함께 돌면 끝나는 차례가 섞이므로 받은 값으로 찾는다 */
function pairRuns(turn: Turn): { call: ModelCall; run: ToolRun | null; round: number }[] {
  const left = [...turn.tools];
  const take = (matches: (run: ToolRun) => boolean) => {
    const index = left.findIndex(matches);
    return index < 0 ? null : left.splice(index, 1)[0]!;
  };
  return turn.rounds.flatMap(({ calls }, round) => calls.map((call) => ({ call, round, run: take((run) => isSame(run.name, call.name) && JSON.stringify(run.input) === JSON.stringify(call.input)) ?? take((run) => isSame(run.name, call.name)) })));
}
/** 번호를 바퀴마다 새로 붙이는 서버도 있다. 같은 번호면 부른 차례로 가린다 */
function resultOf(turn: Turn, round: number, call: ModelCall) {
  const own = turn.rounds[round]!;
  const calls = (keepsOwnMemory(own) ? [own] : turn.rounds.slice(0, round + 1)).flatMap((each) => each.calls).filter(({ id }) => id === call.id);
  return (keepsOwnMemory(own) ? own : turn.rounds[round + 1])?.results.filter(({ id }) => id === call.id)[calls.indexOf(call)];
}
const runsOf = (turns: readonly Turn[]) => turns.flatMap((turn) => turn.tools);
/** 규칙에 적힌 도구. `글.md` 같은 파일 이름은 아니다 */
const toolsInText = (text: string) => [...text.matchAll(/`([a-z][A-Za-z]*\.[a-z][A-Za-z]*)`/g)].map((match) => match[1]!).filter((name) => !/\.(md|outline|json|pdf|txt)$/.test(name));

const RULES: readonly Rule[] = [
  {
    id: 'pack.parts', group: '규칙 팩', title: '규칙 팩의 모든 조각이 차례대로 모델에 갔다', otherwise: 'bad',
    check: ({ turns }) => {
      const rounds = eachRound(turns).filter(({ round, index }) => !keepsOwnMemory(round) || index === 0);
      return {
        wrong: rounds.flatMap(({ turn, round, where }) => {
          let from = 0;
          return turn.start.parts.flatMap(({ name, text }) => {
            if (text.trim() === '') return [`${where}: ${name}이 비어 있음`];
            const found = round.instruction.indexOf(text, from);
            if (found >= 0) from = found + text.length;
            return found >= 0 ? [] : [`${where}: ${name}이 ${round.instruction.includes(text) ? '다른 차례에 있음' : '빠짐'}`];
          });
        }),
        seen: rounds.length === 0 ? null : turns.map((turn) => `${nameOf(turn)}: ${turn.start.recipe} 차림 ${turn.start.parts.length}조각`).join(', '),
      };
    },
  },
  {
    id: 'pack.recipe', group: '규칙 팩', title: '맨 위와 보조가 저마다의 규칙을 받았다', otherwise: 'bad',
    check: ({ turns }) => ({
      wrong: turns.flatMap((turn) => {
        const hasHelperRules = turn.start.parts.some(({ name }) => name.endsWith('/helper.md'));
        const expected = turn.start.agentId === 'main' ? 'main' : 'helper';
        return turn.start.recipe === expected && hasHelperRules === (expected === 'helper') ? [] : [`${nameOf(turn)}: ${expected} 규칙이어야 하는데 ${turn.start.recipe}`];
      }),
      seen: turns.length === 0 ? null : `맨 위 ${turns.filter(({ start }) => start.agentId === 'main').length}번, 보조 ${turns.filter(({ start }) => start.agentId !== 'main').length}번`,
    }),
  },
  {
    id: 'pack.mentions', group: '규칙 팩', title: '규칙이 말하는 도구를 모델이 정말 쓸 수 있다', otherwise: 'warn',
    check: ({ turns }) => {
      const mentioned = turns.map((turn) => ({ turn, names: [...new Set(turn.start.parts.filter(({ source }) => source === 'pack').flatMap(({ text }) => toolsInText(text)))] }));
      return {
        wrong: mentioned.flatMap(({ turn, names }) => names.filter((name) => !turn.start.tools.some((tool) => isSame(tool.name, name))).map((name) => `${nameOf(turn)}: ${name}을 쓰라고 했지만 받은 도구에 없음`)),
        seen: mentioned.some(({ names }) => names.length > 0) ? [...new Set(mentioned.flatMap(({ names }) => names))].join(', ') : null,
      };
    },
  },
  {
    id: 'input.prompt', group: '규칙 팩', title: '부탁과 앞 대화가 빠짐없이 갔다', otherwise: 'bad',
    check: ({ turns }) => ({
      wrong: turns.flatMap((turn) => {
        const first = turn.rounds[0];
        if (!first) return [];
        const missing = [...turn.start.history.map(({ text }) => text), turn.start.prompt].filter((text) => !first.text.includes(text));
        return missing.map((text) => `${nameOf(turn)}: 「${firstLine(text)}」이 빠짐`);
      }),
      seen: turns.some(({ rounds }) => rounds.length > 0) ? turns.map((turn) => `${nameOf(turn)}: 앞 대화 ${turn.start.history.length}마디`).join(', ') : null,
    }),
  },
  {
    id: 'input.tools', group: '규칙 팩', title: '도구를 하나도 빠뜨리지 않고 알려 줬다', otherwise: 'bad',
    check: ({ turns, cutShort }) => {
      const rounds = eachRound(turns).filter(({ turn }) => turn.start.tools.length > 0);
      return {
        wrong: rounds.flatMap(({ turn, round, where }) => {
          if (round.tools === null) return cutShort ? [] : [`${where}: 저쪽 프로그램이 도구 목록을 받아 가지 않음`];
          const missing = turn.start.tools.filter(({ name }) => !round.tools!.some((given) => isSame(given, name)));
          return missing.length === 0 ? [] : [`${where}: ${missing.map(({ name }) => name).join(', ')}이 빠짐`];
        }),
        seen: rounds.some(({ round }) => round.tools) ? turns.map((turn) => `${nameOf(turn)}: ${turn.start.tools.length}개`).join(', ') : null,
      };
    },
  },
  {
    id: 'react.run', group: '생각하고 해 보기', title: '모델이 부른 도구를 모두 실행했다', otherwise: 'bad',
    check: ({ turns, cutShort }) => {
      const pairs = turns.flatMap((turn) => pairRuns(turn).map((pair) => ({ ...pair, where: at(turn, pair.round) })));
      return { wrong: cutShort ? [] : [
        ...pairs.filter(({ run }) => !run).map(({ call, where }) => `${where}: ${call.name}이 실행되지 않음`),
        ...turns.flatMap((turn) => unasked(turn).map(({ name }) => `${nameOf(turn)}: ${name}을 실행했지만 모델이 부른 기록이 없음`)),
      ], seen: pairs.length === 0 ? null : `${pairs.length}번 부름` };
    },
  },
  {
    id: 'react.observe', group: '생각하고 해 보기', title: '실행한 결과가 그대로 모델에게 돌아갔다', otherwise: 'bad',
    check: ({ turns, cutShort }) => {
      const pairs = turns.flatMap((turn) => pairRuns(turn).map((pair) => ({ ...pair, turn, result: resultOf(turn, pair.round, pair.call), where: at(turn, pair.round) })));
      return {
        wrong: pairs.flatMap(({ turn, call, run, round, result, where }) => {
          const isLast = !turn.rounds[round + 1];
          if (!result) return cutShort && isLast ? [] : [`${where}: ${call.name}의 결과를 모델이 받지 못함`];
          if (!run) return [];
          // 실패의 글은 JSON 안에서 따옴표가 바뀌어 있을 수 있다
          const expected = run.ok ? [JSON.stringify(run.output)] : [run.error ?? '', JSON.stringify(run.error ?? '').slice(1, -1)];
          return expected.some((text) => result.text.includes(text)) ? [] : [`${where}: ${call.name}의 결과가 실행한 것과 다름`];
        }),
        seen: pairs.length === 0 ? null : `${pairs.filter(({ result }) => result).length}개가 돌아감`,
      };
    },
  },
  {
    id: 'react.memory', group: '생각하고 해 보기', title: '바퀴가 넘어가도 앞에 오간 말이 남아 있다', otherwise: 'bad',
    check: ({ turns }) => {
      const later = eachRound(turns).filter(({ round, index }) => index > 0 && !keepsOwnMemory(round));
      return {
        wrong: later.flatMap(({ turn, round, index, where }) => (turn.rounds[index - 1]!.messages.every((message, place) => round.messages[place] === message) && round.messages.length > turn.rounds[index - 1]!.messages.length ? [] : [`${where}: 앞 바퀴의 말이 바뀌었거나 빠짐`])),
        seen: later.length === 0 ? null : `${later.length}번 이어짐`,
      };
    },
  },
  {
    id: 'react.steer', group: '생각하고 해 보기', title: '도중에 더한 말이 모델에 갔다', otherwise: 'bad',
    check: ({ turns, cutShort }) => {
      const steers = turns.flatMap((turn) => turn.steers);
      const sent = eachRound(turns).map(({ round }) => ({ at: round.sent.at, text: round.text }));
      return { wrong: cutShort ? [] : steers.filter((steer) => !sent.some((each) => each.at >= steer.at && each.text.includes(steer.text))).map(({ text }) => `「${firstLine(text)}」이 가지 않음`), seen: steers.length === 0 ? null : `${steers.length}마디` };
    },
  },
  {
    id: 'react.answer', group: '생각하고 해 보기', title: '더 부를 것이 없을 때 답으로 끝냈다', otherwise: 'bad',
    check: ({ turns, cutShort }) => {
      const last = turns.flatMap((turn) => (turn.rounds.length > 0 ? [{ turn, round: turn.rounds.at(-1)! }] : []));
      return {
        wrong: cutShort ? [] : last.flatMap(({ turn, round }) => (round.received.length === 0 ? [`${nameOf(turn)}: 돌아온 것이 없음`] : round.answer.trim() === '' ? [`${nameOf(turn)}: 답이 비어 있음`] : [])),
        seen: last.length === 0 ? null : turns.map((turn) => `${nameOf(turn)}: ${turn.rounds.length}바퀴`).join(', '),
      };
    },
  },
  {
    id: 'react.repeat', group: '생각하고 해 보기', title: '실패한 것을 똑같이 되풀이하지 않았다', otherwise: 'warn',
    check: ({ turns }) => {
      const failed = runsOf(turns).filter(({ ok }) => !ok);
      const counts = new Map<string, number>();
      for (const { agentId, name, input } of failed) {
        const key = `${agentId} ${name} ${JSON.stringify(input)}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      return { wrong: [...counts].filter(([, count]) => count > 1).map(([key, count]) => `${key.split(' ')[1]}이 같은 값으로 ${count}번 실패`), seen: failed.length === 0 ? null : `실패 ${failed.length}번` };
    },
  },
  {
    id: 'loop.reread', group: '스스로 확인하기', title: '고친 문서를 다시 읽어 견줬다', otherwise: 'warn',
    check: ({ turns, cutShort }) => {
      const runs = runsOf(turns).filter(({ ok }) => ok);
      const uriOf = ({ input }: ToolRun) => (input as { uri?: unknown } | null)?.uri;
      const lastEdits = new Map(runs.flatMap((run, index) => (run.access === 'edit' && typeof uriOf(run) === 'string' ? [[uriOf(run) as string, index] as const] : [])));
      return {
        wrong: cutShort ? [] : [...lastEdits].filter(([uri, index]) => !runs.slice(index + 1).some((run) => run.access === 'read' && uriOf(run) === uri)).map(([uri]) => `${uri}을 고친 뒤 다시 읽지 않음`),
        seen: lastEdits.size === 0 ? null : `문서 ${lastEdits.size}개`,
      };
    },
  },
  {
    id: 'loop.finish', group: '스스로 확인하기', title: '끝내기 전에 남은 것이 없는지 물었다', otherwise: 'warn',
    check: ({ turns, cutShort }) => {
      const runs = runsOf(turns).filter(({ ok }) => ok);
      const last = runs.findLastIndex(({ name, access }) => access === 'edit' || name === 'task.save');
      return { wrong: last < 0 || cutShort || runs.slice(last + 1).some(({ name }) => name === 'task.finish') ? [] : ['할 일을 적었거나 문서를 고쳤는데 task.finish를 부르지 않음'], seen: last < 0 ? null : 'task.finish를 부름' };
    },
  },
  {
    id: 'loop.helper', group: '스스로 확인하기', title: '보조는 읽기만 했고, 그 결론이 맡긴 쪽에 돌아갔다', otherwise: 'bad',
    check: ({ turns, cutShort }) => {
      const helpers = turns.filter(({ start }) => start.agentId !== 'main');
      const spawned = runsOf(turns).filter(({ name, ok }) => name === 'agent.spawn' && ok);
      const edited = helpers.flatMap((turn) => turn.tools.filter(({ access }) => access === 'edit').map(({ name }) => `${nameOf(turn)}: ${name}으로 문서를 고침`));
      const lost = helpers.flatMap((turn) => {
        const answer = turn.rounds.at(-1)?.answer.trim() ?? '';
        return turn.error !== null || answer === '' || spawned.some(({ output }) => String((output as { result?: unknown } | null)?.result ?? '').includes(answer)) ? [] : [`${nameOf(turn)}: 결론이 돌아가지 않음`];
      });
      return { wrong: [...edited, ...(cutShort ? [] : lost)], seen: helpers.length === 0 ? null : `보조 ${helpers.length}` };
    },
  },
  {
    id: 'end', group: '끝', title: '맡긴 일이 제대로 끝났다', otherwise: 'bad',
    check: ({ entries, turns }) => {
      const end = entries.find((entry) => entry.kind === 'end');
      const how = { done: '다 함', stopped: '멈춤', failed: '실패', cut: '갑자기 끊김' };
      return {
        wrong: [
          ...(end && ['failed', 'cut'].includes(end.how) ? [how[end.how]] : []),
          ...turns.flatMap((turn) => (turn.error === null || turn.error.startsWith('cancelled') ? [] : [`${nameOf(turn)}: ${turn.error}`])),
          ...(entries.some((entry) => entry.kind === 'full') ? ['너무 커서 뒤쪽은 남기지 않음'] : []),
        ],
        seen: end ? how[end.how] : null,
      };
    },
  },
];

/** 남긴 원문만 보고 판단한다. 모델에게 묻지 않는다 */
export function checkTrace(entries: readonly TraceEntry[]): Check[] {
  const turns = readTurns(entries);
  const end = entries.find((entry) => entry.kind === 'end');
  const context: Context = { entries, turns, cutShort: end?.how !== 'done' || entries.some((entry) => entry.kind === 'full') };
  return RULES.map(({ id, group, title, otherwise, check }) => {
    const { wrong, seen } = check(context);
    return { id, group, title, verdict: wrong.length > 0 ? otherwise : seen === null ? 'none' : 'ok', details: wrong.length > 0 ? wrong : seen === null ? [] : [seen] };
  });
}
