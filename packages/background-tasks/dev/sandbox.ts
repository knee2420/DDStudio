import type { BackgroundTasks, SubmitRequest } from '../src/index';
import type { ConsoleView, KindView, Method, PresetId } from './consoleTypes';
import { runScenario, tally } from './scenarioKit';
import { CRAWL_SCENARIOS } from './crawlScenarios';
import { SCENARIOS } from './scenarios';
import { createTeamConsole } from './teamConsole';
import { openWorld, type World } from './world';
import { thirtyUrls } from './world/site';

const ALL = [...SCENARIOS, ...CRAWL_SCENARIOS];

/** 준비된 상황을 앱 하나에 맡긴다 */
function createConsole() {
  let opening: Promise<World> | undefined;
  let heard: string[] = [];
  let loggedIn = false;
  let sandbox = false;
  let turn = 0;

  const say = (text: string) => void (heard = [text, ...heard].slice(0, 20));
  const listen = (tasks: BackgroundTasks) => {
    tasks.onFinished((job) => job.parent === null && say(`${job.owner}: 「${job.title}」 끝남. ${tally(job)}`));
    tasks.onAsk((job, item) => say(`${job.owner}: ${item.label}이 묻습니다. ${item.question}`));
  };
  const world = () =>
    (opening ??= openWorld({ sandbox, answerMs: 250 }).then((one) => {
      listen(one.tasks);
      return one;
    }));
  const view = async (): Promise<ConsoleView> => {
    const { tasks } = await world();
    return { jobs: tasks.list(), seats: tasks.seats(), heard, loggedIn, sandbox };
  };
  const reset = async () => {
    const last = opening;
    opening = undefined;
    heard = [];
    loggedIn = false;
    await (await last)?.close();
  };

  const requests: Record<PresetId, (w: World) => Omit<SubmitRequest, 'owner'>> = {
    web: ({ site }) => ({ kind: 'web.read', title: 'URL 30개 읽기', input: { urls: thirtyUrls(site) } }),
    docs: (w) => ({ kind: 'docs.parse', title: '문서 더미 뜯기', input: { paths: Array.from({ length: 12 }, (_, i) => w.file(`문서 ${i + 1}.md`, i === 4 ? '깨진 파일' : `# 제목 ${i + 1}\n## 작은 제목`)) } }),
    pdf: () => ({ kind: 'pdf.deck', title: '연구 보고서.pdf → 지식 덱', input: { name: '연구 보고서.pdf', pages: 80, pageMs: 60 } }),
    team: () => ({ kind: 'agent.run', title: '메인 둘이 나눠 조사', input: ['시장 조사', '경쟁사 조사'].map((name) => ({ name, helpers: ['국내', '해외', '숫자'].map((part) => ({ name: part, ms: 900 })) })) }),
    ask: () => ({ kind: 'agent.run', title: '보고서 형식 정하기', input: [{ name: '보고서 쓰기', helpers: [], question: '표로 쓸까요, 글로 쓸까요?' }] }),
    stubborn: (w) => ({ kind: 'file.write', title: '파일 이름 바꾸기', input: [{ path: w.file(`고칠 것 ${turn}.txt`), steps: 300, stubborn: true }] }),
    code: () => ({ kind: 'code.run', title: '합계 구하기', input: { code: 'console.log([3, 5, 8].reduce((a, b) => a + b))' } }),
  };

  return {
    dispose: reset,
    handlers: {
      view,
      reset: () => reset().then(view),
      submit: async ({ id }: { id: PresetId }) => {
        const w = await world();
        turn += 1;
        await w.tasks.submit({ ...requests[id](w), owner: `대화 ${turn}` });
        return view();
      },
      stop: async ({ id }: { id: string }) => {
        // 멈추는 도중을 화면이 볼 수 있게 끝까지 기다리지 않는다
        void (await world()).tasks.stop(id);
        return view();
      },
      rerun: async ({ id }: { id: string }) => {
        await (await world()).tasks.rerun(id);
        return view();
      },
      answer: async ({ id, value }: { id: string; value: string }) => {
        (await world()).tasks.answer(id, value);
        return view();
      },
      forget: async ({ id }: { id: string }) => {
        await (await world()).tasks.forget(id);
        return view();
      },
      login: async () => {
        (await world()).site.login();
        loggedIn = true;
        return view();
      },
      crash: async () => {
        const back = await (await world()).relaunch('crash', { before: listen });
        say(`앱을 다시 켬. 이어서 ${back.continued}개, 끊김 ${back.interrupted}개`);
        return view();
      },
      sandbox: async ({ on }: { on: boolean }) => {
        await reset();
        sandbox = on;
        return view();
      },
      kinds: async (): Promise<KindView[]> =>
        (await world()).tasks.kinds().map((kind) => ({
          name: kind.name,
          label: kind.label,
          uses: kind.uses,
          group: kind.group ? `묶음마다 ${kind.group.limit}개` : '-',
          retry: kind.retry ? `${kind.retry.times}번까지` : '하지 않음',
          afterRestart: kind.afterRestart === 'continue' ? '남은 것을 이어서' : '끊겼다고 표시',
          timeout: kind.timeoutMs ? `${kind.timeoutMs / 1_000}초` : '-',
          place: kind.place ?? '앱 안',
          refused: kind.sandbox && !sandbox ? '격리할 곳이 없음' : null,
        })),
    },
  };
}

/** 화면이 부르는 기능. 이름은 METHODS와 같다 */
export function createSandbox() {
  const { dispose, handlers } = createConsole();
  const team = createTeamConsole();
  return {
    dispose: async () => void (await Promise.all([dispose(), team.dispose()])),
    handlers: {
      ...handlers,
      ...team.handlers,
      scenarios: () => ALL.map(({ run: _run, ...info }) => info),
      runScenario: ({ id }: { id: string }) => {
        const scenario = ALL.find((one) => one.id === id);
        if (!scenario) throw new Error(`모르는 시험: ${id}`);
        return runScenario(scenario);
      },
    } satisfies Record<Method, unknown>,
  };
}
