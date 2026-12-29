import type { AgentId } from 'contracts';
import { registerAgentProvider, type AgentTask } from '../../../../../platform/agentHost/common/agentProvider';
import { AppError } from '../../../../../platform/ipc/common/appError';

/** `${3.content.snapshotId}`. 세 번째로 부른 command의 답에서 값을 꺼낸다 */
function fill(value: unknown, outputs: readonly unknown[]): unknown {
  if (Array.isArray(value)) return value.map((item) => fill(item, outputs));
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, outputs)]));
  if (typeof value !== 'string') return value;
  const get = (path: string): unknown => {
    const [index, ...keys] = path.split('.');
    return keys.reduce<unknown>((from, key) => (Array.isArray(from) ? from.at(Number(key)) : (from as Record<string, unknown> | undefined)?.[key]), outputs[Number(index) - 1]);
  };
  const whole = /^\$\{([^}]+)\}$/.exec(value);
  return whole ? get(whole[1]!) : value.replaceAll(/\$\{([^}]+)\}/g, (_, path: string) => String(get(path)));
}

/** `보조=이름`처럼 앞에 붙여 다른 에이전트로 부른다 */
const CALL = /^(?:@(\S+)\s+)?([a-z][A-Za-z]*(?:\.[A-Za-z]+)+)\s*(\{.*\})?$/;

async function run(task: AgentTask): Promise<void> {
  const outputs: unknown[] = [];
  const agents = new Map<string, AgentId>();
  for (const line of task.request.prompt.split('\n').map((each) => each.trim())) {
    if (task.signal.aborted) return;
    for (const { text } of task.takeAdditions()) task.say({ kind: 'text', text: `더한 말을 받음: ${text}\n\n` });
    const wait = /^!wait (\d+)$/.exec(line);
    const call = CALL.exec(line);
    if (line === '') continue;
    if (line === '!wake') {
      const { job } = await task.nextWake();
      task.say({ kind: 'text', text: job ? `깨어남: ${job.kind} ${job.status}\n\n` : '깨어남: 더한 말\n\n' });
    } else if (line === '!crash') process.exit(3);
    else if (wait) await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, Number(wait[1]));
      task.signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
    });
    else if (line.startsWith('!fail ')) throw new AppError('io_error', line.slice(6));
    else if (line.startsWith('!think ')) task.say({ kind: 'thinking', text: `${line.slice(7)}\n` });
    else if (line.startsWith('!limit ')) {
      const answer = await task.requestApproval({ kind: 'limit', text: line.slice(7), why: '한도를 넘었습니다', allowText: false, choices: [{ id: 'more', label: '더 하기', detail: '', recommended: true }, { id: 'stop', label: '그만', detail: '', recommended: false }] });
      task.say({ kind: 'text', text: `한도의 답: ${answer.choiceIds.join(', ')}\n\n` });
    } else if (call) {
      const [, who, command, input = '{}'] = call;
      try {
        const given = fill(JSON.parse(input), outputs) as Record<string, unknown>;
        const output = await task.execute(command!, given, { agentId: who === undefined ? undefined : agents.get(who) });
        outputs.push(output);
        const { agent } = output as { agent?: { agentId: AgentId; name: string } };
        if (command === 'agent.spawn' && agent) agents.set(agent.name, agent.agentId);
        if (command === 'task.save') task.say({ kind: 'todos', todos: given['todos'] as never });
      } catch (error) {
        const { code, message } = AppError.from(error);
        if (task.signal.aborted) return;
        outputs.push({ error: { code, message } });
        task.say({ kind: 'text', text: `${command} 안 됨 (${code}): ${message}\n\n` });
      }
    } else task.say({ kind: 'text', text: `${fill(line, outputs) as string}\n\n` });
  }
}

/** 모델 없이, 시킨 말에 적힌 차례대로 도는 에이전트. 시험과 개발에 쓴다 */
registerAgentProvider({
  id: 'scripted',
  run,
  /** 물음에 적힌 `!답 …`을 그대로 답한다. 다듬어 달라는 물음이면 `!다듬은답 …`. `\\n`은 줄바꿈. `!늦게 300`이면 그만큼 기다린다 */
  async answer(_, { prompt }, signal) {
    const last = (name: string) => [...prompt.matchAll(new RegExp(`!${name} (.+)`, 'g'))].at(-1)?.[1];
    const wait = Number(last('늦게') ?? 0);
    if (wait > 0) await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, wait);
      signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
    });
    if (signal.aborted) throw new AppError('cancelled', '멈췄습니다');
    const failure = last('실패');
    if (failure) throw new AppError('io_error', failure);
    const answer = (/<다듬기>/.test(prompt) && last('다듬은답')) || last('답') || '정해 둔 답이 없습니다';
    return { text: answer.replaceAll('\\n', '\n'), tokens: null, cost: null, durationMs: wait };
  },
});
