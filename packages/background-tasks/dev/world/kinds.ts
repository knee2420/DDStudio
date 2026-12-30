import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { TaskError, type TaskKind } from '../../src/index';
import type { CodeResult } from './places';

const texts = (value: unknown, name: string): string[] => {
  const list = (value as Record<string, unknown> | null)?.[name];
  if (!Array.isArray(list) || !list.every((one) => typeof one === 'string')) throw new Error(`${name}에 글의 목록이 필요합니다`);
  return list;
};
/** 같은 쪽을 가리키는 주소를 하나로 본다 */
const cleanUrl = (text: string) => {
  const url = new URL(text);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (key.startsWith('utm_')) url.searchParams.delete(key);
  return url.href;
};

const webRead: TaskKind<string[], string> = {
  name: 'web.read',
  label: '웹 페이지 읽기',
  parse: (input) => texts(input, 'urls').map(cleanUrl),
  // 시험 서버는 주소의 첫 마디가 사이트다. 앱에서는 host를 쓴다
  split: (urls) => urls.map((url) => ({ key: url, label: new URL(url).pathname, input: url, group: new URL(url).pathname.split('/')[1]! })),
  uses: ['network'],
  group: { limit: 2 },
  retry: { times: 2, baseDelayMs: 100 },
  afterRestart: 'continue',
  timeoutMs: 700,
  async run(url, { signal, report }) {
    report({ doing: '여는 중' });
    let response: Response;
    try {
      response = await fetch(url, { signal });
    } catch (error) {
      signal.throwIfAborted();
      throw new TaskError('network', '연결하지 못했습니다', { temporary: true, cause: error });
    }
    if (response.status === 401) throw new TaskError('login', '로그인이 필요합니다');
    if (response.status === 404) throw new TaskError('not_found', '없는 페이지입니다');
    if (response.status === 429) throw new TaskError('rate_limited', '잠시 뒤에 다시 오라고 합니다', { temporary: true, retryAfterMs: Number(response.headers.get('retry-after') ?? 1) * 1_000 });
    if (!response.ok) throw new TaskError('server', `서버가 ${response.status}로 답했습니다`, { temporary: response.status >= 500 });
    report({ doing: '읽는 중' });
    const text = await response.text();
    return { summary: `${text.length.toLocaleString()}자`, result: { url, text }, missing: response.headers.has('x-truncated') ? '본문의 뒷부분' : undefined };
  },
};

const docsParse: TaskKind<string[], string> = {
  name: 'docs.parse',
  label: '문서 뜯어보기',
  parse: (input) => texts(input, 'paths'),
  split: (paths) => paths.map((path) => ({ key: path, label: basename(path), input: path })),
  uses: ['cpu'],
  afterRestart: 'continue',
  timeoutMs: 10_000,
  place: 'worker',
  async run(path, { call }) {
    const parsed = await call<{ headings: string[] }>('parse', { path });
    return { summary: `제목 ${parsed.headings.length}개`, result: parsed };
  },
};

interface PageRange {
  from: number;
  to: number;
  pageMs: number;
}
const pdfPages: TaskKind<PageRange[], PageRange> = {
  name: 'pdf.pages',
  label: 'PDF 쪽 읽기',
  parse: (input) => input as PageRange[],
  split: (ranges) => ranges.map((range) => ({ key: `${range.from}-${range.to}`, label: `${range.from}~${range.to}쪽`, input: range })),
  uses: ['cpu'],
  afterRestart: 'continue',
  place: 'worker',
  async run(range, { call, report }) {
    const total = range.to - range.from + 1;
    const { facts, empty } = await call<{ facts: string[]; empty: number[] }>('pages', range, (done) => report({ done: Number(done), total }));
    return { summary: `핵심 ${facts.length}개`, result: facts, missing: empty.length > 0 ? `글이 없는 쪽 ${empty.join(', ')}` : undefined };
  },
};

interface DeckInput {
  name: string;
  pages: number;
  chunk: number;
  pageMs: number;
}
const pdfDeck: TaskKind<DeckInput, DeckInput> = {
  name: 'pdf.deck',
  label: 'PDF에서 지식 덱 뽑기',
  parse: (input) => ({ chunk: 10, pageMs: 10, ...(input as Pick<DeckInput, 'name' | 'pages'>) }),
  split: (input) => [{ key: input.name, input }],
  uses: ['model'],
  afterRestart: 'continue',
  async run({ pages, chunk, pageMs }, { submit, wait, result, report }) {
    report({ doing: '쪽을 나눠 읽는 중' });
    const ranges = Array.from({ length: Math.ceil(pages / chunk) }, (_, i) => ({ from: i * chunk + 1, to: Math.min((i + 1) * chunk, pages), pageMs }));
    const reading = await submit({ kind: 'pdf.pages', input: ranges, title: '쪽 읽기', as: 'pages' });
    const read = await wait(reading.id);
    report({ doing: '카드로 묶는 중' });
    const facts: string[] = [];
    const missing: string[] = [];
    for (const item of read.items) {
      if (item.status === 'done' || item.status === 'partial') facts.push(...((await result(item.id)) as string[]));
      if (item.missing) missing.push(item.missing.replace('글이 없는 쪽 ', ''));
      if (item.failure) missing.push(item.label);
    }
    await sleep(100);
    const cards = Array.from({ length: Math.ceil(facts.length / 5) }, (_, i) => facts.slice(i * 5, i * 5 + 5));
    return { summary: `카드 ${cards.length}장`, result: cards, missing: missing.length > 0 ? `읽지 못한 쪽: ${missing.join(', ')}` : undefined };
  },
};

interface AgentInput {
  name: string;
  helpers: { name: string; ms: number }[];
  question?: string;
}
const agentRun: TaskKind<AgentInput[], AgentInput> = {
  name: 'agent.run',
  label: '메인 에이전트',
  parse: (input) => input as AgentInput[],
  split: (agents) => agents.map((agent) => ({ key: agent.name, input: agent })),
  uses: ['model'],
  afterRestart: 'mark',
  async run({ helpers, question }, { submit, wait, ask, report }) {
    report({ doing: '계획 세우는 중' });
    await sleep(50);
    const answer = question ? String(await ask(question)) : null;
    let done = 0;
    if (helpers.length > 0) {
      const team = await submit({ kind: 'agent.help', input: helpers, title: '보조에게 맡긴 일' });
      done = (await wait(team.id)).counts.done;
    }
    report({ doing: '정리하는 중' });
    await sleep(50);
    return { summary: answer ?? `보조 ${helpers.length}명 가운데 ${done}명의 결과를 모음` };
  },
};
const agentHelp: TaskKind<{ name: string; ms: number }[], { name: string; ms: number }> = {
  name: 'agent.help',
  label: '보조 에이전트',
  parse: (input) => input as { name: string; ms: number }[],
  split: (helpers) => helpers.map((helper) => ({ key: helper.name, input: helper })),
  uses: ['model'],
  afterRestart: 'mark',
  async run({ ms }, { signal, report }) {
    report({ doing: '조사하는 중' });
    await sleep(ms, undefined, { signal });
    return { summary: '조사 끝' };
  },
};

const codeRun: TaskKind<{ code: string; files: string[] }, { code: string; files: string[] }> = {
  name: 'code.run',
  label: '코드 실행',
  parse: (input) => ({ files: [], ...(input as { code: string }) }),
  split: (input) => [{ key: 'code', label: '코드 1개', input }],
  uses: ['cpu'],
  afterRestart: 'mark',
  timeoutMs: 3_000,
  place: 'sandbox',
  sandbox: ({ files }) => ({ read: files, outputBytes: 2_000, memoryMb: 128 }),
  async run({ code }, { call }) {
    const done = await call<CodeResult>('node', { code });
    if (done.exitCode !== 0) throw new TaskError('exit_code', `종료 코드 ${done.exitCode}: ${done.output.trim().slice(0, 300)}`);
    return { summary: done.output.trim().slice(0, 200), result: done, missing: done.truncated ? '한도를 넘긴 출력' : undefined };
  },
};

interface WriteInput {
  path: string;
  steps: number;
  stubborn: boolean;
}
/** 파일을 고치는 일. 두 번 하면 안 되므로 retry를 적지 않는다 */
const fileWrite: TaskKind<WriteInput[], WriteInput> = {
  name: 'file.write',
  label: '파일 고치기',
  parse: (input) => input as WriteInput[],
  split: (writes) => writes.map((write) => ({ key: write.path, label: basename(write.path), input: write })),
  uses: ['cpu'],
  afterRestart: 'mark',
  place: 'worker',
  async run(write, { call, report }) {
    await call('write', write, (done) => report({ done: Number(done), total: write.steps }));
    return { summary: `${readFileSync(write.path).length}번 고침` };
  },
};

export const KINDS: TaskKind[] = [webRead, docsParse, pdfDeck, pdfPages, agentRun, agentHelp, codeRun, fileWrite];
