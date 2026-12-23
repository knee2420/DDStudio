import { findCssViolations } from 'dev-book/css-rules';
import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import en from '../locales/en.json';
import ko from '../locales/ko.json';
import { findQuote } from '../src/core/quote';
import { groupByPage, pickProvider, toRegion, type RenderMarker } from '../src/index';

const root = join(import.meta.dirname, '..');
const pdf = { id: 'pdf', mimes: ['application/pdf'], extensions: ['pdf'] };
const image = { id: 'image', mimes: ['image/png'], extensions: ['png'] };

it('형식을 먼저 보고, 모르면 확장자로 고른다', () => {
  const pick = (name: string, mime?: string) => pickProvider([pdf, image], { name, mime })?.id;
  expect(pick('보고서.PDF')).toBe('pdf');
  expect(pick('이름없음', 'application/pdf; charset=binary')).toBe('pdf');
  expect(pick('a.pdf', 'application/octet-stream')).toBe('pdf');
  expect(pick('a.pdf', 'image/png')).toBe('image');
  expect(pick('a.zip')).toBeUndefined();
  expect(pick('pdf')).toBeUndefined();
});

it('여러 줄을 감싸 쪽 크기 1 기준으로 바꾸고 쪽 밖은 자른다', () => {
  const page = { width: 200, height: 100 };
  expect(toRegion([{ x: 20, y: 10, width: 100, height: 10 }, { x: 0, y: 20, width: 50, height: 10 }], page)).toEqual({ x: 0, y: 0.1, width: 0.6, height: expect.closeTo(0.2) });
  expect(toRegion([{ x: -10, y: 0, width: 500, height: 50 }], page)).toEqual({ x: 0, y: 0, width: 1, height: 0.5 });
  expect(toRegion([], page)).toBeNull();
});

it('표시를 쪽별로 묶는다', () => {
  const marker = (id: string, page: number): RenderMarker => ({ id, page, kind: 'evidence', region: { x: 0, y: 0, width: 1, height: 1 } });
  const grouped = groupByPage([marker('a', 2), marker('b', 1), marker('c', 2)]);
  expect(grouped.get(2)?.map((m) => m.id)).toEqual(['a', 'c']);
});

it('비슷한 글은 낱말 단위로 알려 준다', () => {
  const page = '시장은 커질 것으로 추정된다. 연평균 성장률은 17.5%이며, 추세가 이어질 것으로 보인다.';
  const { matches, closest } = findQuote([page], '연평균 성장률은 71.5%이며, 추세가 이어질');
  expect(matches).toEqual([]);
  expect(closest!.map(({ start, end }) => page.slice(start, end))).toEqual(['연평균 성장률은 17.5%이며, 추세가 이어질']);
});

it('core는 provider를 모르고 provider끼리도 서로 모른다', async () => {
  const probe = (file: string, code: string) => probeBoundaries(root, file, code);
  expect(await probe('src/core/probe.ts', "import '../providers/pdf/index';")).toHaveLength(1);
  expect(await probe('src/ui/probe.ts', "import '@embedpdf/react/stage';")).toHaveLength(1);
  expect(await probe('src/providers/image/probe.ts', "import '../pdf/index';")).toHaveLength(1);
  expect(await probe('src/providers/pdf/probe.ts', "import '@embedpdf/react/stage'; import './index';")).toEqual([]);
});

it('디자인 토큰만 쓰고 두 언어의 문구가 빠짐없다', () => {
  expect(findCssViolations(join(root, 'src/parts/parts.css'))).toEqual([]);
  expect(findCssViolations(join(root, 'dev/dev.css'))).toEqual([]);
  expect(Object.keys(en)).toEqual(Object.keys(ko));
});
