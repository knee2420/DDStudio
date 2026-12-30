import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalLightProvider } from 'filesystem/node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/base/common/event';
import { createLinkResolver } from '../../src/editor/common/linkResolver';
import { rewriteLinks } from 'search-index';
import { extractorFor, toReadable } from '../../src/editor/common/textExtractors';
import { FileHostService } from '../../src/platform/files/node/fileService';
import type { HostWorkspace, IWorkspaceHostService } from '../../src/platform/workspaces/common/workspaces';
import { NoTelemetry } from '../../src/platform/telemetry/common/telemetry';
import { IndexStorageService } from '../../src/platform/storage/node/indexStorageService';
import { SearchIndexHostService } from '../../src/workbench/services/searchIndex/node/searchIndexHostService';

describe('링크가 가리키는 파일', () => {
  const links = createLinkResolver(['가.md', 'a/가.md', 'a/b/나 글.md', '그림/표.png', 'a/계획.outline', 'a/b/계획.md']);
  it('같은 폴더, 맨 위, 끝이 맞는 것의 차례로 고른다', () => {
    expect(links.resolve('가', null)).toBe('가.md');
    expect(links.resolve('가', 'a/b.md')).toBe('a/가.md');
    expect(links.resolve('../가.md', 'a/b/나 글.md')).toBe('a/가.md');
    expect(links.resolve('b/나%20글', null)).toBe('a/b/나 글.md');
    expect(links.resolve('표.png', 'a/가.md')).toBe('그림/표.png');
    expect(links.resolve('표', null)).toBeNull();
    expect(links.resolve('계획', null)).toBe('a/계획.outline');
    expect(links.resolve('/a/가', 'a/b/계획.md')).toBe('a/가.md');
  });
  it('새로 적을 때는 이름만, 같은 이름이 있으면 경로', () => {
    expect([links.linkTo('a/b/나 글.md'), links.linkTo('a/가.md'), links.linkTo('그림/표.png')]).toEqual(['나 글', 'a/가', '표.png']);
  });
  it('고쳐 적을 때는 적던 모양을 따른다', () => {
    const after = createLinkResolver(['글.md', 'a/b/새.md', 'c/새.md', 'c/홀로.md']);
    const was = (target: string, path: string, from = '글.md') => ({ target, path, from });
    expect(after.write('c/홀로.md', '글.md', was('옛', 'c/옛.md'))).toBe('홀로');
    expect(after.write('c/홀로.md', '글.md', was('옛.md', 'c/옛.md'))).toBe('홀로.md');
    expect(after.write('a/b/새.md', '글.md', was('a/옛', 'a/옛.md'))).toBe('a/b/새');
    expect(after.write('c/새.md', 'a/b/새.md', was('../../c/옛.md', 'c/옛.md', 'a/b/새.md'))).toBe('../../c/새.md');
    expect(after.write('c/새.md', '글.md', was('옛', 'c/옛.md'))).toBe('c/새');
  });
});

it('앱의 문법과 아웃라인에서도 뽑는다', () => {
  const targets = (uri: string, text: string) => extractorFor(uri)!(text).links.map(({ target }) => target);
  expect(targets('가.md', '[wikilink target="폴더/나"] ![[그림.png]] \n\n:::documentEmbed {target="다.md" heading="제목"} :::\n\n:::syncedBlock {target="라" block="s1"} :::\n\n[[#제목]] `[[코드]]`')).toEqual(['폴더/나', '그림.png', '다.md', '라']);
  expect(extractorFor('가.md')!('[tag name="여행/일본"] #봄 [tag name="봄"] 글#아님 `#코드`').tags.toSorted()).toEqual(['봄', '여행/일본']);
  const outline = JSON.stringify({ title: '일', rootNodes: [{ id: 'a', text: '[[가]] 보기 #급함', color: '#ff00aa', file: { target: '그림/표.png' }, children: [] }] }, null, 2);
  expect(targets('일.outline', outline)).toEqual(['가', '그림/표.png']);
  expect(extractorFor('일.outline')!(outline).tags).toEqual(['급함']);
  const line = outline.split('\n').find((each) => each.includes('[[가]]'))!;
  const at = line.indexOf('가');
  expect(toReadable('일.outline', { line: 5, text: line, ranges: [[at, at + 1]] })).toEqual({ line: 5, text: '[[가]] 보기 #급함', ranges: [[2, 3]] });
  expect(extractorFor('그림.png')).toBeNull();
  expect(targets('글.md', ':::video {src="폴더/내 영상 #1.mp4"} :::\n\n:::audio {title="a } b" src="소리.mp3" controls} :::\n\n:::pdf {src="보고서.pdf" page="3"} :::\n\n:::video {src="https://a.b/c.mp4"} :::')).toEqual(['폴더/내 영상 #1.mp4', '소리.mp3', '보고서.pdf']);
});

it('문서를 옮기면 저장 표기의 링크도 고친다', () => {
  const text = '[[가]] [wikilink target="가" label="가"] `[[가]]`\n\n:::documentEmbed {target="가"} :::\n';
  expect(rewriteLinks(text, extractorFor('글.md')!, new Map([['가', '나']]))).toEqual({ text: '[[나]] [wikilink target="나" label="가"] `[[가]]`\n\n:::documentEmbed {target="나"} :::\n', count: 3 });
});

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** 진짜 폴더와 진짜 DB로 본체의 색인만 켠다 */
async function startIndex(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'dd-index-'));
  cleanups.push(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const storage = new IndexStorageService({ indexesPath: join(root, '색인') });
  const open = async (id: string, content: Record<string, string>): Promise<HostWorkspace> => {
    const rootPath = join(root, id);
    for (const [path, text] of Object.entries(content)) {
      mkdirSync(join(rootPath, path, '..'), { recursive: true });
      writeFileSync(join(rootPath, path), text);
    }
    const provider = await createLocalLightProvider({ rootDir: rootPath });
    cleanups.push(() => provider.dispose());
    return { id, name: id, rootPath, files: provider };
  };
  const changed = new Emitter<HostWorkspace | null>();
  const state = { current: await open('하나', files) as HostWorkspace | null };
  const workspaces = { onDidChange: changed.event, get current() { return state.current; }, require: () => state.current! } as unknown as IWorkspaceHostService;
  const host = new FileHostService(workspaces);
  const notify = vi.fn();
  const service = new SearchIndexHostService(workspaces, host, storage, new NoTelemetry(), { notify });
  cleanups.push(() => { service.dispose(); host.dispose(); });
  return {
    service,
    storage,
    disk: (path: string) => readFileSync(join(state.current!.rootPath, path), 'utf8'),
    write: (path: string, text: string) => writeFileSync(join(state.current!.rootPath, path), text),
    rename: (from: string, to: string) => state.current!.files.rename(from, to),
    find: async (text: string) => (await service.current.search({ text, matchCase: false, limit: 100 })).groups.map(({ path }) => path),
    async switchTo(id: string, content: Record<string, string>) {
      state.current = await open(id, content);
      changed.fire(state.current);
    },
  };
}

describe('작업 폴더의 색인', () => {
  it('파일이 바뀌면 스스로 따라간다', async () => {
    const { service, find, write } = await startIndex({ '가.md': '봄계획을 세웠다', '표.csv': '계획,1' });
    expect(await find('계획')).toEqual(['가.md', '표.csv']);
    write('나.md', '새 계획 [[가]]');
    await vi.waitFor(async () => expect((await service.current.backlinks('가.md')).map(({ path }) => path)).toEqual(['나.md']), 5000);
    expect(await find('새 계획')).toEqual(['나.md']);
  });
  it('편집기에서 만든 태그도 태그로 찾고, 그 줄을 보인다', async () => {
    const { service } = await startIndex({ '가.md': '첫 줄\n\n둘째 [tag name="여행"] 글', '나.md': '#여행/일본 간다', '다.md': '여행 #봄' });
    const { groups } = await service.current.query({ text: 'tag:여행', matchCase: false, limit: 100 });
    expect(groups.map(({ path, matches }) => [path, ...matches.map(({ line, text, ranges }) => [line, ...ranges.map(([from, to]) => text.slice(from, to))])])).toEqual([['가.md', [3, '여행']], ['나.md', [1, '#여행']]]);
    expect(await service.current.tags()).toEqual(expect.arrayContaining([{ tag: '여행', count: 1 }, { tag: '여행/일본', count: 1 }, { tag: '봄', count: 1 }]));
  });
  it('폴더마다 따로 담고, 바꾸면 그 폴더의 것만 본다', async () => {
    const { service, storage, find, switchTo } = await startIndex({ '가.md': '하나의 글' });
    await service.current.links('가.md');
    await switchTo('둘', { '나.md': '둘의 글' });
    expect(await find('의 글')).toEqual(['나.md']);
    await service.current.links('나.md');
    for (const id of ['하나', '둘']) {
      const store = storage.open(id);
      expect((await store.load()).length).toBe(1);
      store.close();
    }
  });
  it('다시 만들면 지우고 파일에서 새로 뽑는다', async () => {
    const { service, find } = await startIndex({ '가.md': '봄계획 [[나]]', '나.md': '' });
    await service.current.links('가.md');
    service.rebuild();
    expect(await find('봄계획')).toEqual(['가.md']);
    expect((await service.current.backlinks('나.md')).map(({ path }) => path)).toEqual(['가.md']);
  });
  it('옮긴 뒤 링크를 고친다. 고칠 수 없는 문서가 있어도 나머지는 고친다', async () => {
    const { service, disk, rename } = await startIndex({ '가.md': '', '나.md': '[[가]]와 [가](가.md) `[[가]]`\r\n', '다.md': '[[가#절|이름]]' });
    const plan = await service.current.planMove([{ from: '가.md', to: 'a/새 이름.md' }]);
    await rename('가.md', 'a/새 이름.md');
    const fixes = [{ uri: '없음.md', replace: [['가', '나']] as [string, string][], count: 1 }, ...plan.map(({ path, replace, count }) => ({ uri: path, replace: [...replace] as [string, string][], count }))];
    expect(await service.fix(fixes)).toEqual({ links: 3, documents: 2, failed: ['없음.md'] });
    expect(disk('나.md')).toBe('[[새 이름]]와 [가](새%20이름.md) `[[가]]`\r\n');
    expect(disk('다.md')).toBe('[[새 이름#절|이름]]');
  });
});
