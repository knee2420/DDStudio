import { describe, expect, test } from 'vitest';

// 폴더 규약: 있어야 할 파일이 빠지면 실패한다. (파일을 불러오지는 않고 경로만 모은다)
const filesByFolder = (paths: string[]) => {
  const folders = new Map<string, string[]>();
  for (const path of paths) {
    const [, folder, file] = path.match(/^(.+)\/([^/]+)$/)!;
    folders.set(folder, [...(folders.get(folder) ?? []), file]);
  }
  return [...folders];
};

const PAGE_FILES = ['demo.ts', 'doc.md', 'roundtrip.md'];

const features = filesByFolder(
  Object.keys(import.meta.glob(['./features/*/*', '../src/contrib/*/test/*/*'], { query: '?raw' })),
);
const startPages = filesByFolder(Object.keys(import.meta.glob('./exports/*/*', { query: '?raw' })));

describe('기능 폴더 (불릿 하나 = 폴더 하나)', () => {
  test.each(features)('%s', (folder, files) => {
    const name = folder.split('/').at(-1);
    expect(files).toEqual(expect.arrayContaining(PAGE_FILES));
    // 화면 없이 도는 테스트나 화면 테스트 중 하나는 있어야 한다
    expect(files.some((file) => file === `${name}.test.ts` || file === `${name}.browser.test.tsx`)).toBe(true);
  });
});

describe('시작하기 페이지 폴더', () => {
  test.each(startPages)('%s', (_folder, files) => {
    expect(files).toEqual(expect.arrayContaining(PAGE_FILES));
  });
});

/** contribution.ts의 원문과 등록 목록의 원문 */
const contributionFiles = import.meta.glob<string>('../src/contrib/*/*/contribution.ts', { query: '?raw', import: 'default', eager: true });
const lists = import.meta.glob<string>('../src/editor.all*.ts', { query: '?raw', import: 'default', eager: true });
const layers = [...new Set(Object.keys(import.meta.glob('../src/contrib/*/{common,browser}/*', { query: '?raw' })).map((path) => path.replace(/\/[^/]+$/, '')))];

describe('contrib 등록 (기능 하나 = 묶음 하나)', () => {
  // 앱이 편집기 둘레에 따로 놓는 화면만 있는 폴더. 편집기에 더하는 것이 없다
  const around = ['../src/contrib/find/browser', '../src/contrib/frontmatter/browser', '../src/contrib/wordCount/browser'];
  test.each(layers.filter((path) => !around.includes(path)))('%s', (path) => {
    const [, name, layer] = path.match(/contrib\/(\w+)\/(\w+)$/)!;
    expect(contributionFiles[`${path}/contribution.ts`]).toContain(`name: '${name}'`);
    const list = lists[layer === 'common' ? '../src/editor.all.ts' : '../src/editor.all.browser.ts'];
    expect(list).toContain(`  ${name}${layer === 'common' ? '' : 'View'},\n`);
  });
});
