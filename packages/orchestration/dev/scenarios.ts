import type { Area, Plan, StepContext, StepOrder } from '../src/index';
import type { MemoryFolder } from './memoryFolder';

/** 스토리북에서 돌려 보는 일. 진짜 에이전트 대신 정해 둔 대로 고친다 */
export interface Scenario {
  name: string;
  about: string;
  plan: Plan;
  /** 앱이 다시 할 때 달라지는 것. 처음에는 실패하는 일을 보일 때 쓴다 */
  run: (order: StepOrder, context: StepContext, folder: MemoryFolder) => Promise<unknown>;
}

export const FILES = { '기획/개요.md': '제목\n본문\n맺음말', '기획/일정.md': '1월\n2월\n3월', '자료/메모.md': '메모' };

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), reject(new Error('멈춤'))), { once: true });
  });
const edit = (path: string): Area => ({ path, mode: 'edit' });
const agent = (id: string, title: string, more: Partial<Plan['steps'][number]> = {}) => ({ id, title, kind: 'agent', ...more });

function setLine(folder: MemoryFolder, { workspaceId, title }: StepOrder, path: string, at: number) {
  const space = folder.in(workspaceId);
  const lines = space.read(path)!.split('\n');
  lines[at] = `${lines[at]} (${title})`;
  space.write(path, lines.join('\n'));
}

export const SCENARIOS: Scenario[] = [
  {
    name: '나눠 조사하고 모으기',
    about: '셋이 함께 조사하고 하나는 처음에 실패합니다. 된 것만 모아 정리하고, 전체는 「일부만 됨」으로 남습니다. 안 된 것만 다시 하면 정리도 다시 합니다.',
    plan: {
      maxRunning: 2,
      steps: [
        agent('a', '국내 조사'),
        agent('b', '해외 조사'),
        agent('c', '가격 조사'),
        agent('sum', '정리', { after: ['a', 'b', 'c'], evenIfFailed: true }),
      ],
    },
    async run({ stepId, title, attempt, before }, { signal, spend }) {
      await wait(400, signal);
      spend({ tokens: 120 });
      if (stepId === 'b' && attempt === 1) throw new Error('사이트가 답하지 않습니다');
      if (stepId === 'sum') return `모은 것: ${before.filter(({ status }) => status === 'done').map((one) => one.title).join(', ')}`;
      return `${title} 결과`;
    },
  },
  {
    name: '같은 문서 함께 고치기',
    about: '둘은 같은 문서의 다른 줄을 고쳐 저절로 합쳐집니다. 셋째는 첫째와 같은 줄을 고쳐, 어떻게 할지 묻습니다.',
    plan: {
      steps: [
        agent('head', '제목 다듬기', { writes: [edit('기획')] }),
        agent('tail', '맺음말 다듬기', { writes: [edit('기획/개요.md')] }),
        agent('late', '제목 바꾸기', { writes: [edit('기획/개요.md')] }),
      ],
    },
    async run(order, { signal }, folder) {
      const at = order.stepId === 'tail' ? 2 : 0;
      await wait(order.stepId === 'late' ? 700 : 300, signal);
      setLine(folder, order, '기획/개요.md', at);
      return '고침';
    },
  },
  {
    name: '폴더 옮기기와 고치기',
    about: '폴더째 옮기는 일은 그 안을 고치는 일이 끝나야 시작합니다. 다른 폴더를 고치는 일은 기다리지 않습니다.',
    plan: {
      steps: [
        agent('edit', '일정 고치기', { writes: [edit('기획/일정.md')] }),
        agent('move', '기획을 보관으로', { writes: [{ path: '기획', mode: 'whole' }, edit('보관')] }),
        agent('note', '메모 고치기', { writes: [edit('자료')] }),
      ],
    },
    async run(order, { signal }, folder) {
      await wait(500, signal);
      if (order.stepId === 'move') folder.in(order.workspaceId).moveFolder('기획', '보관');
      else setLine(folder, order, order.stepId === 'edit' ? '기획/일정.md' : '자료/메모.md', 0);
      return '됨';
    },
  },
  {
    name: '도중에 일 더하기',
    about: '계획을 세우는 일이 할 일을 찾아 더합니다. 정리는 더한 일이 모두 끝난 뒤에 합니다.',
    plan: { steps: [agent('plan', '할 일 찾기'), agent('sum', '정리', { after: ['plan'] })] },
    async run({ stepId }, { signal, add }) {
      await wait(300, signal);
      if (stepId === 'plan') add([agent('x', '첫째 장'), agent('y', '둘째 장')], { before: ['sum'] });
      return '됨';
    },
  },
];
