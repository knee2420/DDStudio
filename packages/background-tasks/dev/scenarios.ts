import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { memoryStore, TaskError, type JobView } from '../src/index';
import { itemOf, quickKind, refusal, tally, until, type Scenario } from './scenarioKit';
import { thirtyUrls } from './world/site';

// 스토리북의 「시나리오 시험」과 test의 자동 시험이 이 목록을 함께 쓴다.

const WEB = 'URL 30개 읽기';
const DOCS = '문서와 긴 PDF';
const TEAM = '메인과 보조 에이전트';
const STOP = '멈추기와 시간 제한';
const RESULT = '끝과 다시 하기';
const RESTART = '앱이 꺼졌다 켜질 때';
const CODE = '코드 실행';
const REGISTRY = '등록과 거절';

const owner = '대화 1';
const size = (path: string) => readFileSync(path).length;

/** 자동 시험을 둘로 나눠 함께 돌리는 기준 */
export const RUNNING_ROLES = [WEB, DOCS, TEAM, STOP];

export const SCENARIOS: Scenario[] = [
  {
    id: 'web-thirty',
    role: WEB,
    title: '30개를 맡기고 안 된 것만 다시 한다',
    why: '에이전트가 자료를 찾다 보면 주소가 한꺼번에 많이 나옵니다. 몇 개가 막혀도 나머지는 이어 가야 합니다.',
    setup: '여섯 사이트의 주소 30개에 중복 2개를 섞습니다. 일곱 쪽은 503, 429, 로그인, 404, 무응답, 잘린 본문으로 답합니다.',
    async run({ check, world }) {
      const { tasks, site } = await world();
      const urls = thirtyUrls(site);
      const asked = Date.now();
      const job = await tasks.submit({ kind: 'web.read', input: { urls }, owner });
      check('읽기를 기다리지 않고 번호를 바로 준다', Date.now() - asked < 300 && job.counts.done === 0, `${Date.now() - asked}ms, ${tally(job)}`);
      check('같은 쪽을 가리키는 주소는 한 번만 읽는다', job.items.length === 30, `주소 ${urls.length}개 → 할 것 ${job.items.length}개`);

      const first = await tasks.wait(job.id);
      check('잠깐의 실패(503, 429)는 저절로 다시 해서 된다', itemOf(first, '/news/2').status === 'done' && itemOf(first, '/blog/3').status === 'done', `/news/2 ${itemOf(first, '/news/2').attempts}번, /blog/3 ${itemOf(first, '/blog/3').attempts}번 만에`);
      check('나머지는 하나하나 이유가 남는다', tally(first) === '됨 25 · 일부 1 · 안 됨 4' && first.status === 'partial', `${tally(first)} (${first.items.filter((i) => i.failure).map((i) => `${i.label} ${i.failure!.code}`).join(', ')})`);
      check('다시 해도 소용없는 것은 저절로 되풀이하지 않는다', site.hits('/docs/1') === 1 && site.hits('/wiki/5') === 1, `로그인 쪽 ${site.hits('/docs/1')}번, 없는 쪽 ${site.hits('/wiki/5')}번`);

      site.login();
      const keys = first.items.filter((item) => item.failure?.code === 'login').map((item) => item.key);
      await tasks.rerun(job.id, keys);
      const second = await tasks.wait(job.id);
      check('로그인한 뒤 두 개만 다시 맡기면 두 개만 읽는다', tally(second) === '됨 27 · 일부 1 · 안 됨 2' && site.hits('/news/1') === 1, `${tally(second)}, 이미 읽은 /news/1은 모두 ${site.hits('/news/1')}번`);
    },
  },
  {
    id: 'web-polite',
    role: WEB,
    title: '한 사이트에 몰리지 않는다',
    why: '같은 사이트에 한꺼번에 열 개를 보내면 막힐 수 있습니다. 그렇다고 다른 사이트까지 기다리게 하면 느려집니다.',
    setup: '한 사이트의 주소 12개 뒤에 다른 사이트의 주소 3개를 섞어 맡깁니다. 사이트마다 2개, 전체로 8개까지입니다.',
    async run({ check, world }) {
      const { tasks, site } = await world();
      const paths = [...Array.from({ length: 12 }, (_, i) => `/big/${i}`), '/a/1', '/b/1', '/c/1'];
      const job = await tasks.submit({ kind: 'web.read', input: { urls: paths.map(site.url) }, owner });
      await tasks.wait(job.id);
      const lastBig = site.times('big').at(-1)!;
      check('한 사이트에는 한 번에 2개까지만 보낸다', site.peak('big') === 2, `가장 많을 때 ${site.peak('big')}개`);
      check('뒤에 있던 다른 사이트는 먼저 읽는다', ['a', 'b', 'c'].every((name) => site.times(name)[0]! < lastBig), `마지막 /big보다 ${lastBig - site.times('c')[0]!}ms 먼저`);
    },
  },
  {
    id: 'web-retry-after',
    role: WEB,
    title: '기다리라고 하면 그 사이트만 기다린다',
    why: '429를 받고도 다른 주소로 계속 두드리면 더 오래 막힙니다.',
    setup: '한 사이트의 첫 쪽이 「1초 뒤에 오라」고 답합니다. 같은 사이트에 넷, 다른 사이트에 하나가 더 있습니다.',
    async run({ check, world }) {
      const { tasks, site } = await world();
      site.set('/slow/0', 'busy');
      const urls = ['/slow/0', '/slow/1', '/slow/2', '/slow/3', '/slow/4', '/fast/1'].map(site.url);
      const began = Date.now();
      const job = await tasks.submit({ kind: 'web.read', input: { urls }, owner });
      await until(() => itemOf(tasks.get(job.id), '/slow/0').status === 'retrying');
      const told = Date.now();
      const cooling = tasks.seats().some((seat) => seat.name === 'web.read:slow' && seat.coolingUntil !== null);
      const done = await tasks.wait(job.id);
      const during = site.times('slow').filter((time) => time > told + 20 && time < told + 900).length;
      check('쉬는 동안 그 사이트에 새로 보내지 않는다', cooling && during === 0, `쉬는 동안 보낸 요청 ${during}개`);
      check('다른 사이트는 기다리지 않는다', site.times('fast')[0]! - began < 500, `${site.times('fast')[0]! - began}ms 만에 시작`);
      check('쉬고 나면 모두 된다', done.status === 'done', tally(done));
    },
  },
  {
    id: 'docs-dump',
    role: DOCS,
    title: '문서 더미를 뜯다가 하나가 프로세스를 죽인다',
    why: '받은 문서 더미에는 깨진 파일이 섞여 있습니다. 하나 때문에 모두 잃으면 안 됩니다.',
    setup: '파일 10개를 진짜 프로세스 2개에 나눠 맡깁니다. 하나는 읽는 순간 프로세스를 죽입니다.',
    async run({ check, world }) {
      const w = await world();
      const paths = Array.from({ length: 10 }, (_, i) => w.file(`문서 ${i + 1}.md`, i === 3 ? '깨진 파일' : `# 제목\n## 작은 제목\n본문 ${i}`));
      const job = await w.tasks.submit({ kind: 'docs.parse', input: { paths }, owner });
      const done = await w.tasks.wait(job.id);
      const broken = itemOf(done, '문서 4.md');
      check('죽인 파일만 실패하고 나머지는 된다', tally(done) === '됨 9 · 안 됨 1', tally(done));
      check('왜 죽었는지 남는다', broken.failure?.message.includes('표를 읽다가 죽었습니다') ?? false, `${broken.failure?.code}: ${broken.failure?.message}`);
    },
  },
  {
    id: 'docs-resources',
    role: DOCS,
    title: '무거운 일이 가벼운 일을 막지 않는다',
    why: '지금 앱은 모든 종류가 자리 두 개를 함께 씁니다. 문서 뜯기 둘이면 웹 읽기도 멈춥니다.',
    setup: 'CPU 자리 2개를 파일 고치기로 채우고 웹 페이지 하나를 읽습니다.',
    async run({ check, world }) {
      const w = await world();
      const writes = [1, 2, 3].map((i) => ({ path: w.file(`${i}.txt`), steps: 30, stubborn: false }));
      const heavy = await w.tasks.submit({ kind: 'file.write', input: writes, owner });
      await until(() => w.tasks.get(heavy.id)!.counts.running === 2);
      const began = Date.now();
      const light = await w.tasks.submit({ kind: 'web.read', input: { urls: [w.site.url('/a/1')] }, owner });
      await w.tasks.wait(light.id);
      const now = w.tasks.get(heavy.id)!;
      check('웹 읽기는 바로 끝난다', now.counts.running === 2 && Date.now() - began < 600, `${Date.now() - began}ms, 그때 파일 고치기는 ${tally(now)}`);
      check('CPU를 쓰는 일은 둘까지만 돈다', now.counts.waiting === 1, `도는 중 ${now.counts.running}, 기다림 ${now.counts.waiting}`);
    },
  },
  {
    id: 'pdf-deck',
    role: DOCS,
    title: '긴 PDF를 나눠 읽고 덱으로 묶는다',
    why: '수백 쪽을 한 번에 읽을 수 없어 나눠 읽고 다시 모아야 합니다. 그림뿐인 쪽은 빠집니다.',
    setup: '45쪽을 10쪽씩 나눠 딸린 작업으로 맡기고, 다 읽으면 카드로 묶습니다. 7의 배수 쪽에는 글이 없습니다.',
    async run({ check, world }) {
      const { tasks } = await world();
      const job = await tasks.submit({ kind: 'pdf.deck', input: { name: '연구 보고서.pdf', pages: 45 }, owner });
      const done = await tasks.wait(job.id);
      const child = tasks.list().find((one) => one.parent?.jobId === job.id);
      const cards = (await tasks.result(done.items[0]!.id)) as string[][];
      check('쪽 읽기가 이 작업에 딸린 것으로 보인다', child?.items.length === 5, `${child?.title}: ${child?.items.length}묶음`);
      check('읽은 것이 모두 카드에 들어간다', cards.flat().length === 39, `카드 ${cards.length}장, 핵심 ${cards.flat().length}개`);
      check('다 됐다고 하지 않고 빠진 쪽을 알린다', done.status === 'partial' && done.items[0]!.missing === '읽지 못한 쪽: 7, 14, 21, 28, 35, 42', `${done.status}, ${done.items[0]!.missing}`);
    },
  },
  {
    id: 'big-result',
    role: DOCS,
    title: '큰 결과는 따로 두고 짧은 말만 준다',
    why: '본문 서른 개를 그대로 돌려주면 에이전트의 문맥이 넘칩니다.',
    setup: '200만 자를 내는 일을 맡깁니다.',
    async run({ check, world }) {
      const { tasks } = await world({ kinds: [quickKind('큰 일', async () => ({ summary: '200만 자', result: '가'.repeat(2_000_000) }))] });
      const done = await tasks.wait((await tasks.submit({ kind: '큰 일', input: ['하나'], owner })).id);
      const shown = JSON.stringify(done).length;
      check('작업을 볼 때는 짧은 말만 온다', shown < 2_000 && done.items[0]!.summary === '200만 자', `${shown.toLocaleString()}자`);
      const full = (await tasks.result(done.items[0]!.id)) as string;
      check('필요할 때 전부 읽을 수 있다', full.length === 2_000_000, `${full.length.toLocaleString()}자`);
    },
  },
  {
    id: 'team-no-deadlock',
    role: TEAM,
    title: '메인이 자리를 다 차지해도 보조가 돈다',
    why: '메인 에이전트가 자리를 쥔 채 보조를 기다리면, 보조는 자리가 없어 영원히 시작하지 못합니다.',
    setup: '모델 자리는 2개입니다. 메인 둘이 동시에 보조를 셋씩 부릅니다.',
    async run({ check, world }) {
      const { tasks } = await world();
      let peak = 0;
      tasks.onChange(() => (peak = Math.max(peak, tasks.seats().find((seat) => seat.name === 'model')!.running)));
      const helpers = ['가', '나', '다'].map((name) => ({ name, ms: 80 }));
      const job = await tasks.submit({ kind: 'agent.run', input: [{ name: '메인 1', helpers }, { name: '메인 2', helpers }], owner });
      const done = await tasks.wait(job.id, AbortSignal.timeout(5_000));
      check('막히지 않고 모두 끝난다', done.status === 'done', done.items.map((item) => item.summary).join(' / '));
      check('그러면서도 모델은 둘까지만 쓴다', peak === 2, `가장 많을 때 ${peak}`);
    },
  },
  {
    id: 'team-ask',
    role: TEAM,
    title: '사람의 답을 기다리는 동안 자리를 내놓는다',
    why: '사람이 자리를 비우면 몇 시간이고 답이 없습니다. 그동안 다른 일이 멈추면 안 됩니다.',
    setup: '모델 자리 2개를 모두 물음을 띄운 메인이 쓰고 있습니다. 뒤에 다른 메인이 기다립니다.',
    async run({ check, world }) {
      const { tasks } = await world();
      const asked: string[] = [];
      tasks.onAsk((_job, item) => void asked.push(item.id));
      const ask = await tasks.submit({ kind: 'agent.run', input: [1, 2].map((i) => ({ name: `묻는 메인 ${i}`, helpers: [], question: '어느 형식으로 쓸까요?' })), owner });
      const other = await tasks.submit({ kind: 'agent.run', input: [{ name: '다른 메인', helpers: [] }], owner });
      const passed = await tasks.wait(other.id, AbortSignal.timeout(3_000));
      await until(() => asked.length === 2);
      check('기다리는 동안 다른 일이 끝난다', passed.status === 'done' && tasks.get(ask.id)!.counts.asking === 2, `다른 메인 ${tally(passed)}, 묻는 중 ${tasks.get(ask.id)!.counts.asking}`);
      for (const id of asked) tasks.answer(id, '표로');
      const done = await tasks.wait(ask.id);
      check('답하면 이어서 끝난다', done.items.every((item) => item.summary === '표로'), done.items.map((item) => item.summary).join(', '));
      check('이미 답한 물음에는 다시 답할 수 없다', !tasks.answer(asked[0]!, '글로'), '받지 않음');
    },
  },
  {
    id: 'team-fair',
    role: TEAM,
    title: '한 대화가 자리를 독차지하지 못한다',
    why: '한 대화에서 100개를 맡기면, 뒤에 온 다른 대화는 100개가 끝날 때까지 기다리게 됩니다.',
    setup: '대화 1이 20개를 먼저 맡기고 대화 2가 2개를 맡깁니다. 자리는 2개입니다.',
    async run({ check, world }) {
      const order: string[] = [];
      const kind = quickKind('짧은 일', async (_name, { owner: who }) => (order.push(who), await sleep(20), { summary: '됨' }));
      const { tasks } = await world({ kinds: [kind] });
      const first = await tasks.submit({ kind: kind.name, input: Array.from({ length: 20 }, (_, i) => `${i}`), owner: '대화 1' });
      const second = await tasks.submit({ kind: kind.name, input: ['가', '나'], owner: '대화 2' });
      await tasks.wait(second.id);
      const left = tasks.get(first.id)!.counts.waiting;
      check('뒤에 온 대화도 자리를 나눠 갖는다', left >= 10, `대화 2가 끝났을 때 대화 1은 ${left}개가 남음`);
      check('먼저 온 대화도 멈추지 않는다', (await tasks.wait(first.id)).status === 'done', `모두 ${order.length}개를 돌림`);
    },
  },
  {
    id: 'stop-family',
    role: STOP,
    title: '메인을 멈추면 보조도 멈추고, 옆의 메인은 그대로 간다',
    why: '메인만 멈추고 보조가 뒤에서 계속 돌면 비용이 계속 나갑니다.',
    setup: '메인 둘이 보조를 둘씩 부릅니다. 그 가운데 메인 1만 멈춥니다.',
    async run({ check, world }) {
      const { tasks } = await world({ resources: { network: 8, cpu: 2, model: 6 } });
      const helpers = ['가', '나'].map((name) => ({ name, ms: 400 }));
      const job = await tasks.submit({ kind: 'agent.run', input: [{ name: '메인 1', helpers }, { name: '메인 2', helpers }], owner });
      const team = (label: string) => tasks.list().find((one) => one.parent?.itemId === itemOf(job, label).id);
      await until(() => team('메인 1')?.counts.running === 2 && team('메인 2')?.counts.running === 2);
      await tasks.stop(itemOf(job, '메인 1').id);
      check('메인 1과 그 보조가 모두 멈춘다', itemOf(tasks.get(job.id), '메인 1').status === 'stopped' && team('메인 1')!.counts.stopped === 2, `메인 1 ${itemOf(tasks.get(job.id), '메인 1').status}, 보조 ${tally(team('메인 1')!)}`);
      const done = await tasks.wait(job.id);
      check('메인 2는 끝까지 간다', itemOf(done, '메인 2').status === 'done' && team('메인 2')!.status === 'done', `메인 2 ${itemOf(done, '메인 2').summary}`);
    },
  },
  {
    id: 'stop-left-behind',
    role: STOP,
    title: '맡긴 일이 먼저 끝나도 딸린 작업까지 멈춘다',
    why: '기다리지 않고 맡겨만 둔 작업은 위의 일이 끝난 뒤에도 돕니다. 위를 멈췄을 때 이것이 남으면 안 됩니다.',
    setup: '보조에게 맡기고 바로 끝나는 일을 돌린 뒤, 그 일을 멈춥니다.',
    async run({ check, world }) {
      const kind = quickKind('맡기고 끝내는 일', async (_name, { submit }) => (await submit({ kind: 'agent.help', input: [{ name: '남은 보조', ms: 5_000 }] }), { summary: '맡겨 둠' }));
      const { tasks } = await world({ kinds: [kind] });
      const job = await tasks.wait((await tasks.submit({ kind: kind.name, input: ['하나'], owner })).id);
      const child = () => tasks.list().find((one) => one.parent?.jobId === job.id)!;
      await until(() => child().counts.running === 1);
      check('위의 일이 끝나도 딸린 작업은 계속 간다', job.status === 'done' && child().status === 'running', `위 ${job.status}, 딸린 작업 ${child().status}`);
      await tasks.stop(job.id);
      check('위를 멈추면 함께 멈추고, 위의 결과는 그대로다', child().status === 'stopped' && tasks.get(job.id)!.status === 'done', `위 ${tasks.get(job.id)!.status}, 딸린 작업 ${child().status}`);
    },
  },
  {
    id: 'stop-one-helper',
    role: STOP,
    title: '보조 하나만 멈춘다',
    why: '엉뚱한 길로 간 보조만 멈추고 나머지 결과는 받고 싶을 때가 있습니다.',
    setup: '보조 셋 가운데 하나를 멈춥니다.',
    async run({ check, world }) {
      const { tasks } = await world({ resources: { network: 8, cpu: 2, model: 6 } });
      const job = await tasks.submit({ kind: 'agent.run', input: [{ name: '메인', helpers: ['가', '나', '다'].map((name) => ({ name, ms: 200 })) }], owner });
      const team = () => tasks.list().find((one) => one.parent?.jobId === job.id);
      await until(() => team()?.counts.running === 3);
      await tasks.stop(itemOf(team()!, '나').id);
      const done = await tasks.wait(job.id);
      check('나머지 보조와 메인은 끝까지 간다', tally(team()!) === '됨 2 · 멈춤 1' && done.status === 'done', `보조 ${tally(team()!)}, ${done.items[0]!.summary}`);
    },
  },
  {
    id: 'stop-stubborn',
    role: STOP,
    title: '말을 안 듣는 일은 강제로 끝내고, 정말 멈춘 뒤에 멈췄다고 한다',
    why: '「멈춤」이라고 보이는데 뒤에서 파일을 계속 고치고 있으면 믿을 수 없습니다.',
    setup: '멈추라는 말을 무시하고 파일을 고치는 일을 진짜 프로세스에서 돌리다 멈춥니다.',
    async run({ check, world }) {
      const w = await world();
      const path = w.file('고치는 파일.txt');
      const job = await w.tasks.submit({ kind: 'file.write', input: [{ path, steps: 200, stubborn: true }], owner });
      await until(() => size(path) >= 3);
      const stopping = w.tasks.stop(job.id);
      check('멈추는 동안에는 「멈추는 중」이다', w.tasks.get(job.id)!.status === 'stopping', w.tasks.get(job.id)!.status);
      await stopping;
      const atStop = size(path);
      await sleep(300);
      check('멈췄다고 한 뒤에는 파일이 바뀌지 않는다', w.tasks.get(job.id)!.status === 'stopped' && size(path) === atStop, `멈춤 때 ${atStop}번, 0.3초 뒤 ${size(path)}번`);
    },
  },
  {
    id: 'stop-overdue',
    role: STOP,
    title: '강제로 끝낼 수 없는 일은 아직 돌고 있다고 알린다',
    why: '앱 안에서 도는 일은 강제로 끝낼 방법이 없습니다. 멈춘 척하면 자리도 거짓으로 비게 됩니다.',
    setup: '멈추라는 말을 1초 동안 듣지 않는 일을 앱 안에서 돌리다 멈춥니다. 0.5초가 지나면 늦는 것으로 봅니다.',
    async run({ check, world }) {
      const { tasks } = await world({
        kinds: [
          quickKind('고집스러운 일', async (_name, { signal }) => {
            await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
            await sleep(1_000);
            throw new Error('이제야 멈춤');
          }),
        ],
      });
      const job = await tasks.submit({ kind: '고집스러운 일', input: ['하나'], owner });
      await until(() => tasks.get(job.id)!.counts.running === 1);
      const stopping = tasks.stop(job.id);
      await until(() => tasks.get(job.id)!.items[0]!.overdue);
      const seat = () => tasks.seats().find(({ name }) => name === 'model')!.running;
      check('늦고 있다고 표시하고 자리도 쥐고 있다', tasks.get(job.id)!.status === 'stopping' && seat() === 1, `${tasks.get(job.id)!.status}, 쓰는 자리 ${seat()}`);
      await stopping;
      check('실제로 멈추면 멈춤이 되고 자리를 내놓는다', tasks.get(job.id)!.status === 'stopped' && seat() === 0, `${tasks.get(job.id)!.status}, 쓰는 자리 ${seat()}`);
    },
  },
  {
    id: 'moves',
    role: STOP,
    title: '상태가 바뀐 것을 하나도 거르지 않고 알린다',
    why: '왜 느렸는지, 어디서 멈췄는지 나중에 알려면 지나간 상태가 차례대로 남아야 합니다.',
    setup: '한 번 실패했다가 되는 일과, 말을 늦게 듣는 일을 함께 맡기고 뒤의 것을 멈춥니다.',
    async run({ check, world }) {
      const { tasks } = await world({
        kinds: [
          quickKind(
            '적어 둘 일',
            async (name, { signal, attempt }) => {
              if (name === '되는 것') {
                if (attempt === 1) throw new TaskError('busy', '잠깐 실패', { temporary: true });
                return { summary: '됨' };
              }
              await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
              await sleep(800);
              throw new Error('이제야 멈춤');
            },
            { retry: { times: 1, baseDelayMs: 10 } },
          ),
        ],
      });
      const seen = new Map<string, string[]>();
      const codes: (string | null)[] = [];
      const late: string[] = [];
      tasks.onMove(({ itemId, from, to, code }) => {
        const before = seen.get(itemId) ?? [];
        if (from !== null && before.at(-1) !== from) before.push(`(빠짐: ${from})`);
        seen.set(itemId, [...before, to]);
        if (to === 'retrying') codes.push(code);
      });
      tasks.onOverdue(({ itemId }) => late.push(itemId));
      const job = await tasks.submit({ kind: '적어 둘 일', input: ['되는 것', '늦는 것'], owner });
      const [good, slow] = job.items.map(({ id }) => id) as [string, string];
      await until(() => tasks.get(job.id)!.counts.done === 1 && tasks.get(job.id)!.counts.running === 1);
      await tasks.stop(slow);
      await tasks.wait(job.id);
      const way = (id: string) => seen.get(id)!.join(' → ');
      check('다시 해서 된 것의 길이 모두 남는다', way(good) === 'waiting → running → retrying → running → done', way(good));
      check('다시 하는 까닭이 함께 온다', codes.join() === 'busy', codes.join());
      check('멈춘 것의 길이 모두 남는다', way(slow) === 'waiting → running → stopping → stopped', way(slow));
      check('늦게 멈추는 것은 한 번만 알린다', late.length === 1 && late[0] === slow, `${late.length}번`);
    },
  },
  {
    id: 'stop-seats',
    role: STOP,
    title: '멈추고 실패해도 자리가 새지 않는다',
    why: '자리가 하나씩 새면 며칠 뒤 아무 일도 시작하지 않게 됩니다.',
    setup: '성공, 실패, 도중에 멈춤, 기다리다 멈춤을 섞어 40개를 돌립니다. 그런 뒤 자리를 셉니다.',
    async run({ check, world }) {
      const kind = quickKind('섞인 일', async (name, { signal }) => {
        await sleep(15, undefined, { signal });
        if (Number(name) % 3 === 0) throw new Error('일부러 실패');
        return { summary: '됨' };
      });
      const { tasks } = await world({ kinds: [kind] });
      const job = await tasks.submit({ kind: kind.name, input: Array.from({ length: 40 }, (_, i) => `${i}`), owner });
      await until(() => tasks.get(job.id)!.counts.done >= 5);
      await tasks.stop(job.id);
      const ended = tasks.get(job.id)!;
      const seat = tasks.seats().find(({ name }) => name === 'model')!;
      check('쓰는 자리와 기다리는 줄이 모두 비었다', seat.running === 0 && seat.waiting === 0, `쓰는 자리 ${seat.running}, 기다림 ${seat.waiting} (${tally(ended)})`);
      const again = await tasks.wait((await tasks.submit({ kind: kind.name, input: ['1', '2'], owner })).id, AbortSignal.timeout(2_000));
      check('다음 일이 바로 돈다', again.status === 'done', tally(again));
    },
  },
  {
    id: 'timeout',
    role: STOP,
    title: '시간이 넘으면 하던 일까지 멈춘다',
    why: '시간 초과라고 알리고 뒤에서 계속 돌면, 다시 했을 때 같은 일이 둘이 됩니다.',
    setup: '0.2초로 제한한 일이 끝없이 돕니다. 사람의 답은 0.5초 뒤에 옵니다.',
    async run({ check, world }) {
      let ticks = 0;
      const endless = quickKind(
        '끝없는 일',
        async (_name, { signal }) => {
          for (;;) {
            await sleep(10, undefined, { signal });
            ticks += 1;
          }
        },
        { timeoutMs: 200 },
      );
      const patient = quickKind('묻는 일', async (_name, { ask }) => ({ summary: String(await ask('계속할까요?')) }), { timeoutMs: 200 });
      const { tasks } = await world({ kinds: [endless, patient] });
      const done = await tasks.wait((await tasks.submit({ kind: endless.name, input: ['하나'], owner })).id);
      const atEnd = ticks;
      await sleep(100);
      check('시간 초과로 끝나고 더 돌지 않는다', done.items[0]!.failure?.code === 'timeout' && ticks === atEnd, `${done.items[0]!.failure?.message}, 그 뒤 ${ticks - atEnd}번 더 돎`);
      tasks.onAsk((_job, item) => void sleep(500).then(() => tasks.answer(item.id, '네')));
      const asked = await tasks.wait((await tasks.submit({ kind: patient.name, input: ['하나'], owner })).id);
      check('사람을 기다린 시간은 세지 않는다', asked.status === 'done', `${asked.status}, ${asked.items[0]!.summary}`);
    },
  },
  {
    id: 'finished-once',
    role: RESULT,
    title: '끝났다는 말은 꼭 한 번 온다',
    why: '맡긴 에이전트는 이 말을 듣고 깨어납니다. 안 오면 영원히 기다리고, 두 번 오면 같은 일을 두 번 합니다.',
    setup: '10개가 거의 동시에 끝나는 일을 맡기고, 안 된 것을 다시 맡깁니다.',
    async run({ check, world }) {
      let broken = true;
      const kind = quickKind('함께 끝나는 일', async (name) => {
        await sleep(20);
        if (name === '3' && broken) throw new Error('이번에는 안 됨');
        return { summary: '됨' };
      }, { uses: ['network'] });
      const { tasks } = await world({ kinds: [kind], resources: { network: 10, cpu: 2, model: 2 } });
      const heard: JobView[] = [];
      tasks.onFinished((job) => void heard.push(job));
      const job = await tasks.submit({ kind: kind.name, input: Array.from({ length: 10 }, (_, i) => `${i}`), owner });
      await tasks.wait(job.id);
      await sleep(50);
      check('한 번 알린다', heard.length === 1, `${heard.length}번, ${heard.map(tally).join(' / ')}`);
      broken = false;
      await tasks.rerun(job.id);
      await tasks.wait(job.id);
      await sleep(50);
      check('다시 맡긴 것이 끝나면 한 번 더 알린다', heard.length === 2 && heard[1]!.status === 'done', `${heard.length}번, ${heard.map(tally).join(' / ')}`);
    },
  },
  {
    id: 'retry-only-safe',
    role: RESULT,
    title: '두 번 하면 안 되는 일은 저절로 다시 하지 않는다',
    why: '파일을 고치거나 메일을 보내는 일을 다시 하면 두 번 고쳐지고 두 번 갑니다.',
    setup: '잠깐의 실패를 내는 일을 둘 돌립니다. 한쪽만 다시 해도 된다고 적혀 있습니다.',
    async run({ check, world }) {
      const calls = { safe: 0, unsafe: 0 };
      const fail = () => {
        throw new TaskError('network', '연결이 끊겼습니다', { temporary: true });
      };
      const { tasks } = await world({
        kinds: [
          quickKind('읽기', async () => (calls.safe++, fail()), { retry: { times: 2, baseDelayMs: 10 } }),
          quickKind('메일 보내기', async () => (calls.unsafe++, fail())),
        ],
      });
      const [read, mail] = await Promise.all(['읽기', '메일 보내기'].map(async (kind) => tasks.wait((await tasks.submit({ kind, input: ['하나'], owner })).id)));
      check('읽기는 정한 횟수만큼 다시 한다', calls.safe === 3 && read!.status === 'failed', `모두 ${calls.safe}번`);
      check('메일은 한 번만 시도한다', calls.unsafe === 1 && mail!.status === 'failed', `모두 ${calls.unsafe}번`);
      check('다시 하면 될 수도 있다는 것은 맡긴 쪽이 안다', mail!.items[0]!.failure?.temporary === true, `temporary: ${mail!.items[0]!.failure?.temporary}`);
    },
  },
  {
    id: 'rerun-limit',
    role: RESULT,
    title: '끝없이 다시 맡기지 못한다',
    why: '에이전트가 안 되는 일을 계속 다시 맡기면 비용만 듭니다.',
    setup: '늘 실패하는 일을 두 번까지만 다시 맡길 수 있게 하고 세 번 맡깁니다.',
    async run({ check, world }) {
      const { tasks } = await world({ maxReruns: 2, kinds: [quickKind('안 되는 일', async () => Promise.reject(new Error('안 됨')))] });
      const job = await tasks.submit({ kind: '안 되는 일', input: ['하나'], owner });
      const answers: string[] = [];
      for (let i = 0; i < 3; i++) {
        await tasks.wait(job.id);
        answers.push(await refusal(tasks.rerun(job.id)));
      }
      check('두 번은 받고 세 번째는 거절한다', answers[1] === '받아들임' && answers[2]!.startsWith('too_many_reruns'), answers.join(' → '));
    },
  },
  {
    id: 'unseen',
    role: RESULT,
    title: '맡긴 대화를 닫은 뒤에 나온 결과도 찾을 수 있다',
    why: '오래 걸리는 일을 맡기고 앱을 끄거나 대화를 닫는 일이 흔합니다.',
    setup: '일을 끝낸 뒤 아무도 보지 않은 채 앱을 껐다 켭니다.',
    async run({ check, world }) {
      const w = await world();
      const job = await w.tasks.submit({ kind: 'web.read', input: { urls: [w.site.url('/a/1')] }, owner });
      await w.tasks.wait(job.id);
      let again = 0;
      await w.relaunch('close', { before: (tasks) => tasks.onFinished(() => (again += 1)) });
      const back = w.tasks.get(job.id)!;
      check('이미 알린 것을 켤 때마다 또 알리지 않는다', again === 0, `다시 알린 횟수 ${again}`);
      check('아직 보지 않은 결과로 남아 있다', back.status === 'done' && !back.seen, `${back.status}, 봄: ${back.seen}`);
      const page = (await w.tasks.result(back.items[0]!.id)) as { text: string };
      check('결과도 그대로 읽힌다', page.text.startsWith('/a/1의 본문'), page.text.slice(0, 14));
      await w.tasks.markSeen(job.id);
      await w.relaunch('close');
      check('본 것은 본 것으로 남는다', w.tasks.get(job.id)!.seen, `봄: ${w.tasks.get(job.id)!.seen}`);
      await w.tasks.forget(job.id);
      await w.relaunch('close');
      check('지우면 결과까지 사라진다', w.tasks.list().length === 0 && (await w.store.readResult(job.id, back.items[0]!.id)) === null, `남은 작업 ${w.tasks.list().length}개`);
    },
  },
  {
    id: 'crash-continue',
    role: RESTART,
    title: '읽던 도중 앱이 갑자기 꺼지면 남은 것부터 한다',
    why: '서른 개 가운데 스무 개를 읽었는데 처음부터 다시 하면 시간과 비용을 버립니다.',
    setup: '12개를 읽다가 넷 이상 됐을 때 적을 틈도 없이 끕니다. 디스크는 진짜 SQLite입니다.',
    async run({ check, note, world }) {
      const w = await world({ answerMs: 120 });
      const paths = Array.from({ length: 12 }, (_, i) => `/s${i % 3}/${i}`);
      const job = await w.tasks.submit({ kind: 'web.read', input: { urls: paths.map(w.site.url) }, owner });
      await until(() => w.tasks.get(job.id)!.counts.done >= 4);
      const heard: string[] = [];
      const saved = await (async () => {
        const back = await w.relaunch('crash', { before: (tasks) => tasks.onFinished((one) => void heard.push(one.id)) });
        note(`이어서 ${back.continued}개, 끊김 ${back.interrupted}개`);
        return back;
      })();
      const done = await w.tasks.wait(job.id);
      await sleep(50);
      const twice = paths.filter((path) => w.site.hits(path) > 1).length;
      check('이미 된 것은 다시 읽지 않는다', saved.continued <= 8 && twice <= 6, `이어서 ${saved.continued}개, 두 번 읽은 것은 하던 도중이던 ${twice}개`);
      check('모두 끝나고 한 번 알린다', done.status === 'done' && heard.length === 1, `${tally(done)}, 알림 ${heard.length}번`);
    },
  },
  {
    id: 'crash-mark',
    role: RESTART,
    title: '두 번 하면 안 되는 일은 끊겼다고 알린다',
    why: '파일을 어디까지 고쳤는지 모르는 채로 다시 시작하면 더 망가집니다.',
    setup: '파일을 고치는 도중 앱을 갑자기 끕니다.',
    async run({ check, world }) {
      const w = await world();
      const path = w.file('고치는 파일.txt');
      const job = await w.tasks.submit({ kind: 'file.write', input: [{ path, steps: 100, stubborn: false }], owner });
      await until(() => size(path) >= 3);
      const heard: JobView[] = [];
      await w.relaunch('crash', { before: (tasks) => tasks.onFinished((one) => void heard.push(one)) });
      const before = size(path);
      await sleep(200);
      check('저절로 다시 하지 않는다', w.tasks.get(job.id)!.status === 'interrupted' && size(path) === before, `${w.tasks.get(job.id)!.status}, 그 뒤 고친 횟수 ${size(path) - before}`);
      check('맡긴 쪽에 끊겼다고 알린다', heard.length === 1 && heard[0]!.items[0]!.failure?.code === 'app_closed', heard[0]?.items[0]?.failure?.message);
      await w.tasks.rerun(job.id);
      await until(() => size(path) > before);
      check('확인한 뒤 직접 다시 맡길 수는 있다', size(path) > before, `다시 고치기 시작함`);
      await w.tasks.stop(job.id);
    },
  },
  {
    id: 'crash-pdf',
    role: RESTART,
    title: '긴 PDF는 읽은 묶음을 두고 이어 읽는다',
    why: '덱을 만드는 일을 처음부터 다시 하면 이미 읽은 수백 쪽을 또 읽게 됩니다.',
    setup: '60쪽을 여섯 묶음으로 읽다가 두 묶음이 됐을 때 앱을 갑자기 끕니다.',
    async run({ check, world }) {
      const w = await world();
      const job = await w.tasks.submit({ kind: 'pdf.deck', input: { name: '책.pdf', pages: 60, pageMs: 15 }, owner });
      const child = () => w.tasks.list().find((one) => one.parent?.jobId === job.id);
      const ready = () => (child() ? child()!.counts.done + child()!.counts.partial : 0);
      await until(() => ready() >= 2);
      await w.relaunch('crash');
      const kept = child()!.items.filter((item) => item.summary !== null).map((item) => [item.key, item.finishedAt]);
      const done = await w.tasks.wait(job.id);
      const same = kept.filter(([key, at]) => child()!.items.find((item) => item.key === key)!.finishedAt === at).length;
      const jobs = w.tasks.list().length;
      check('쪽 읽기 작업이 하나 더 생기지 않는다', jobs === 2, `작업 ${jobs}개`);
      check('끝까지 읽어 덱을 만든다', done.status === 'partial' && child()!.items.every((item) => item.summary !== null), `${done.items[0]!.summary}, ${done.items[0]!.missing}`);
      check('읽어 둔 묶음은 다시 읽지 않는다', kept.length >= 2 && same === kept.length, `꺼지기 전 ${kept.length}묶음 가운데 그대로 쓴 것 ${same}묶음`);
    },
  },
  {
    id: 'crash-loop',
    role: RESTART,
    title: '앱을 죽이는 일은 세 번째부터 저절로 하지 않는다',
    why: '어떤 파일이 앱을 죽인다면, 켤 때마다 그 파일을 다시 열어 앱을 쓸 수 없게 됩니다.',
    setup: '하던 도중 앱이 꺼지는 일을 되풀이합니다. 제대로 닫은 것은 세지 않는지도 봅니다.',
    async run({ check, world }) {
      const kind = quickKind('앱을 죽이는 일', (_name, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('끊김')))));
      const w = await world({ kinds: [kind] });
      const job = await w.tasks.submit({ kind: kind.name, input: ['하나'], owner });
      const now = () => w.tasks.get(job.id)!;
      const running = () => until(() => now().counts.running === 1 && now().items[0]!.attempts > 0).then(() => sleep(50));
      const states: string[] = [];
      await running();
      await w.relaunch('close');
      await running();
      check('제대로 닫은 것은 세지 않는다', now().items[0]!.cuts === 0, `${now().items[0]!.cuts}번`);
      for (let i = 0; i < 3; i++) {
        if (now().counts.running) await running();
        await w.relaunch('crash');
        states.push(now().status);
      }
      check('두 번까지는 이어 하고 세 번째는 멈춘다', states[2] === 'interrupted' && !states.slice(0, 2).includes('interrupted'), states.join(' → '));
      check('까닭을 알린다', now().items[0]!.failure?.code === 'keeps_crashing', now().items[0]!.failure?.message);
    },
  },
  {
    id: 'crash-unknown',
    role: RESTART,
    title: '모르는 종류와 깨진 기록이 있어도 켜진다',
    why: '확장을 지우거나 앱을 예전 버전으로 돌리면 모르는 기록이 남습니다. 그것 때문에 앱이 안 켜지면 안 됩니다.',
    setup: '깨진 기록 둘을 섞고, 웹 읽기를 등록하지 않은 채 다시 켭니다.',
    async run({ check, world }) {
      const inner = memoryStore();
      const w = await world({ answerMs: 300, store: { ...inner, load: async () => [...(await inner.load()), { v: 99, id: '미래의 기록' }, '깨진 글'] } });
      const job = await w.tasks.submit({ kind: 'web.read', input: { urls: [w.site.url('/a/1')] }, owner });
      await until(() => w.tasks.get(job.id)!.counts.running === 1);
      const back = await w.relaunch('crash', { without: ['web.read'] });
      const seen = w.tasks.get(job.id)!;
      check('깨진 기록은 건너뛰고 몇 개인지 알린다', back.unreadable === 2, `${back.unreadable}개`);
      check('모르는 종류도 목록에 보이고 끊김으로 둔다', !seen.known && seen.status === 'interrupted', `${seen.label}: ${seen.items[0]!.failure?.message}`);
      check('다른 일은 그대로 된다', (await w.tasks.wait((await w.tasks.submit({ kind: 'docs.parse', input: { paths: [w.file('a.md', '# 가')] }, owner })).id)).status === 'done', '문서 뜯어보기 됨');
      check('다시 맡기기는 까닭과 함께 거절한다', (await refusal(w.tasks.rerun(job.id))).startsWith('unknown_kind'), await refusal(w.tasks.rerun(job.id)));
    },
  },
  {
    id: 'store-fails',
    role: RESTART,
    title: '디스크에 적지 못하면 맡지 않는다',
    why: '번호를 받았는데 적혀 있지 않으면, 앱이 꺼졌을 때 맡긴 일이 흔적 없이 사라집니다.',
    setup: '저장이 실패하는 디스크로 맡깁니다.',
    async run({ check, world }) {
      const inner = memoryStore();
      let full = true;
      const { tasks } = await world({ store: { ...inner, save: async (job) => (full ? Promise.reject(new Error('디스크가 가득 찼습니다')) : inner.save(job)) }, kinds: [quickKind('일', async () => ({ summary: '됨' }))] });
      const answer = await refusal(tasks.submit({ kind: '일', input: ['하나'], owner }));
      check('맡기기가 실패하고 아무것도 돌지 않는다', answer.includes('가득') && tasks.list().length === 0, `${answer}, 작업 ${tasks.list().length}개`);
      full = false;
      check('적을 수 있게 되면 된다', (await tasks.wait((await tasks.submit({ kind: '일', input: ['하나'], owner })).id)).status === 'done', '됨');
    },
  },
  {
    id: 'code-refused',
    role: CODE,
    title: '격리할 곳이 없으면 코드를 돌리지 않는다',
    why: '에이전트가 쓴 코드를 사용자와 같은 권한으로 돌리면 파일을 지우거나 열쇠를 읽을 수 있습니다.',
    setup: '지금의 앱처럼 격리할 곳이 없습니다. 격리하지 않는 곳을 그 이름으로 넣어 속여도 봅니다.',
    async run({ check, world }) {
      const none = await world();
      const answer = await refusal(none.tasks.submit({ kind: 'code.run', input: { code: 'console.log(1)' }, owner }));
      check('맡기는 순간 거절한다', answer.startsWith('not_isolated') && none.tasks.list().length === 0, answer);
      let ran = false;
      const fake = await world({ places: { sandbox: { isolated: false, call: async () => void (ran = true) } } });
      const again = await refusal(fake.tasks.submit({ kind: 'code.run', input: { code: 'console.log(1)' }, owner }));
      check('격리하지 않는 곳에서 대신 돌리지 않는다', again.startsWith('not_isolated') && !ran, `${again.split(':')[0]}, 실행됨: ${ran}`);
    },
  },
  {
    id: 'code-rules',
    role: CODE,
    title: '적어 준 것만 풀어 준다',
    why: '코드가 필요한 파일은 읽되 나머지에는 손대지 못해야 합니다.',
    setup: 'Node의 권한 모드로 흉내 낸 곳에서 돌립니다. 계약을 확인하는 용도이고 실제 격리로 쓰지 않습니다.',
    async run({ check, world }) {
      const w = await world({ sandbox: true });
      const open = w.file('열어 준 파일.txt', '읽어도 되는 글');
      const shut = w.file('비밀.txt', '비밀');
      const run = async (code: string, files: string[] = []) => (await w.tasks.wait((await w.tasks.submit({ kind: 'code.run', input: { code, files }, owner })).id)).items[0]!;
      const read = (path: string) => `import { readFileSync } from 'node:fs'; console.log(readFileSync(${JSON.stringify(path)}, 'utf8'))`;
      const [ok, no, child, loud, bad] = await Promise.all([
        run(read(open), [open]),
        run(read(shut), [open]),
        run(`import { execSync } from 'node:child_process'; execSync('whoami')`),
        run(`for (let i = 0; i < 500; i++) console.log('시끄러운 출력')`),
        run(`process.exit(3)`),
      ]);
      check('적어 준 파일은 읽는다', ok!.summary === '읽어도 되는 글', ok!.summary ?? ok!.failure?.message);
      check('적지 않은 파일은 못 읽는다', no!.status === 'failed' && !JSON.stringify(no).includes('비밀"'), no!.failure?.message.match(/ERR_\w+/)?.[0] ?? no!.failure?.message);
      check('다른 프로그램을 띄우지 못한다', child!.status === 'failed', child!.failure?.message.match(/ERR_\w+/)?.[0] ?? child!.failure?.message);
      check('넘친 출력은 버리고 알린다', loud!.status === 'partial', loud!.missing);
      check('종료 코드를 그대로 알리고 저절로 다시 하지 않는다', bad!.failure?.code === 'exit_code' && bad!.attempts === 1, `${bad!.failure?.message.trim()} 시도 ${bad!.attempts}번`);
    },
  },
  {
    id: 'code-endless',
    role: CODE,
    title: '끝나지 않는 코드는 시간이 되면 끝낸다',
    why: '에이전트가 쓴 코드에는 끝없는 반복이 흔합니다.',
    setup: '끝없이 도는 코드를 3초로 제한해 돌립니다.',
    async run({ check, world }) {
      const { tasks } = await world({ sandbox: true });
      const done = await tasks.wait((await tasks.submit({ kind: 'code.run', input: { code: 'for (;;);' }, owner })).id);
      check('시간 초과로 끝난다', done.items[0]!.failure?.code === 'timeout', done.items[0]!.failure?.message);
    },
  },
  {
    id: 'registry-new-kind',
    role: REGISTRY,
    title: '새 도구는 등록만 하면 된다',
    why: '앞으로 오래 걸리는 도구가 계속 늘어납니다. 그때마다 이 패키지를 고치면 안 됩니다.',
    setup: '영상 받아쓰기라는 새 종류를 켜져 있는 동안 등록하고, 다 쓴 뒤 뺍니다.',
    async run({ check, world }) {
      const { tasks } = await world();
      const remove = tasks.register(quickKind('영상 받아쓰기', async (name, { report }) => (report({ doing: '듣는 중' }), await sleep(20), { summary: `${name} 받아씀` })));
      const done = await tasks.wait((await tasks.submit({ kind: '영상 받아쓰기', input: ['강의.mp4', '회의.mp4'], owner })).id);
      check('맡기기, 진행, 결과가 바로 된다', done.status === 'done', done.items.map((item) => item.summary).join(', '));
      remove();
      const answer = await refusal(tasks.submit({ kind: '영상 받아쓰기', input: ['또.mp4'], owner }));
      check('빼면 거절한다', answer.startsWith('unknown_kind'), answer);
    },
  },
  {
    id: 'registry-guards',
    role: REGISTRY,
    title: '위험하게 적은 종류는 등록하지 않는다',
    why: '잘못 적은 종류는 나중에 앱을 멈추게 하거나 위험한 일을 두 번 하게 합니다. 등록할 때 잡아야 합니다.',
    setup: '한도 없는 종류, 모르는 자원을 쓰는 종류, 저절로 다시 하는 코드 실행을 등록해 봅니다.',
    async run({ check, world }) {
      const { tasks } = await world();
      const attempt = (more: object) => {
        try {
          tasks.register(quickKind('새 종류', async () => ({ summary: '' }), more));
          return '등록됨';
        } catch (error) {
          return (error as Error).message;
        }
      };
      const answers = [attempt({ uses: [] }), attempt({ uses: ['gpu'] }), attempt({ place: 'sandbox', sandbox: () => ({}), afterRestart: 'mark', retry: { times: 1, baseDelayMs: 1 } }), attempt({ name: 'web.read' })];
      check('모두 까닭과 함께 거절한다', !answers.includes('등록됨'), answers.join('\n'));
    },
  },
  {
    id: 'registry-refuse',
    role: REGISTRY,
    title: '받을 수 없는 것은 맡기는 순간 거절한다',
    why: '맡은 뒤에 실패하면 에이전트가 한참 기다린 끝에 압니다.',
    setup: '틀린 입력, 빈 목록, 너무 많은 항목, 요금제에 없는 기능, 끝없이 자기를 부르는 작업을 맡깁니다.',
    async run({ check, world }) {
      let deepest = '';
      const nest = quickKind('자기를 부르는 일', async (_name, { submit, wait }) => {
        try {
          await wait((await submit({ kind: '자기를 부르는 일', input: ['또'] })).id);
        } catch (error) {
          deepest = (error as TaskError).code;
        }
        return { summary: '됨' };
      });
      const paid = quickKind('유료 기능', async () => ({ summary: '됨' }), { feature: 'deep-research' });
      const { tasks } = await world({ kinds: [nest, { ...paid, maxItems: 3 }, quickKind('작은 일', async () => ({ summary: '됨' }), { maxItems: 3 })], admit: ({ feature }) => (feature ? '유료 요금제에서 쓸 수 있습니다' : null) });
      const ask = (kind: string, input: unknown) => refusal(tasks.submit({ kind, input, owner }));
      const answers = [await ask('web.read', { urls: ['주소가 아님'] }), await ask('작은 일', []), await ask('작은 일', ['1', '2', '3', '4']), await ask('유료 기능', ['1'])];
      check('까닭을 알 수 있는 이름으로 거절한다', answers.map((answer) => answer.split(':')[0]).join() === 'bad_input,empty,too_many,not_allowed', answers.join('\n'));
      const job = await tasks.wait((await tasks.submit({ kind: nest.name, input: ['처음'], owner })).id);
      check('작업이 작업을 낳는 깊이를 막는다', deepest === 'too_deep' && tasks.list().length === 4 && job.status === 'done', `작업 ${tasks.list().length}개에서 ${deepest}`);
    },
  },
];
