import type { FindOptions, Uri } from 'contracts';
import { OUTLINE_FORMAT_VERSION, serializeOutline } from 'editor-outline';
import { describe, expect, it } from 'vitest';
import { locate, quoteAt } from '../../src/editor/common/anchors';
import { describeEditor } from '../../src/editor/common/agent/documentGuide';
import { findInDocument } from '../../src/editor/common/findInDocument';
import { readLibrary } from '../../src/workbench/contrib/library/common/library';

const uri = '글.md';
const find = (text: string, options: Partial<FindOptions> = {}, of = uri) =>
  findInDocument(of, text, { text: '여행', replacement: '출장', matchCase: false, wholeWord: false, regex: false, ...options }).map(({ group, nodeType, reason }) => (group === 'change' ? 'change' : `${nodeType}:${reason}`));

describe('찾기는 표기를 글로 보지 않는다', () => {
  it.each([
    ['#여행 간다', 'notation:태그'],
    ['[tag name="여행"] 간다', 'notation:태그'],
    ['[[여행]] 간다', 'documentLink:문서 링크'],
    ['[wikilink target="여행"] 간다', 'documentLink:문서 링크'],
    ['[@ id="여행" label="홍길동"] 씨', 'notation:사람'],
    ['식은 $여행^2$ 이다', 'notation:문장 안 수식'],
    ['$$\n여행\n$$', 'notation:수식 블록'],
    ['글 %%여행%% 끝', 'notation:숨은 주석'],
    ['글[^여행]', 'notation:각주 번호'],
    ['가리킬 문단 ^여행', 'change'],
    [':::pdf {src="여행.pdf"} :::', 'link:링크 주소'],
    [':::documentEmbed {target="여행"} :::', 'documentLink:문서 링크'],
    ['![그림](여행.png)', 'link:링크 주소'],
    ['<span class="여행">글</span>', 'notation:HTML'],
    ['`여행`', 'code:코드'],
    ['그냥 여행 간다', 'change'],
    ['**여행** ==여행==', 'change'],
    ['[여행](a.md)', 'change'],
    ['![여행](a.png)', 'change'],
    ['<b>여행</b>', 'change'],
  ])('%s', (markdown, wanted) => expect(new Set(find(`${markdown}\n`))).toEqual(new Set([wanted])));

  it('블록의 크기 값도, 제목은 글이다', () => {
    expect(find(':::youtube {src="https://a.b" width="480"} :::\n', { text: '480' })).toEqual(['notation:유튜브']);
    expect(find('가리킬 문단 ^intro\n', { text: 'intro' })).toEqual(['notation:블록 이름']);
    expect(find(':::callout {type="tip" title="여행 안내"}\n\n여행\n\n:::\n')).toEqual(['change', 'change']);
    expect(find(':::callout {type="tip"}\n\n글\n\n:::\n', { text: 'tip' })).toEqual(['notation:블록의 속성']);
  });

  it('줄바꿈이 CRLF여도, 앞에 문서 속성이 있어도 자리가 맞는다', () => {
    expect(find('---\n제목: 글\n---\n\n첫 줄\n\n- 여행 #여행\n'.replaceAll('\n', '\r\n'))).toEqual(['change', 'notation:태그']);
  });

  it('아웃라인의 불릿도 그 편집기가 아는 표기를 건너뛴다', () => {
    const outline = serializeOutline({ version: OUTLINE_FORMAT_VERSION, id: 'o', title: '', rootNodes: [{ id: 'a', text: '여행 #여행 [[여행]] `여행` [여행](여행.md) **여행**', children: [] }] } as never);
    expect(find(outline, {}, '일.outline')).toEqual(['change', 'notation:태그', 'documentLink:문서 링크', 'code:코드', 'change', 'link:링크 주소', 'change']);
  });
});

describe('화면에서 고른 글의 자리를 파일에서 찾는다', () => {
  const at = (text: string, exact: string) => {
    const span = locate(uri, text, { kind: 'quote', exact, prefix: '', suffix: '' });
    return span && text.slice(span.start, span.end);
  };
  it.each([
    ['담당은 [@ id="hong" label="홍길동"] 입니다', '담당은 @홍길동 입니다', '담당은 [@ id="hong" label="홍길동"] 입니다'],
    ['글 [tag name="여행"] 끝', '글 #여행 끝', '글 [tag name="여행"] 끝'],
    ['앞 {++더한++} 뒤', '앞 더한 뒤', '앞 {++더한++} 뒤'],
    ['글[^1] 끝', '글 끝', '글[^1] 끝'],
    ['[보일](<내 글.md> "제목") 글', '보일 글', '보일](<내 글.md> "제목") 글'],
    ['A &amp; B', 'A & B', 'A &amp; B'],
    ['> 첫 줄\n> 둘째 줄', '첫 줄 둘째 줄', '첫 줄\n> 둘째 줄'],
  ])('%s', (text, shown, wanted) => expect(at(`${text}\n`, shown)).toBe(wanted));
  it('찾은 자리는 그대로 다시 찾는다', () => {
    const text = '하나 #가\n\n하나 #가\n';
    const span = { start: text.lastIndexOf('하나'), end: text.length - 1 };
    expect(locate(uri, text, quoteAt(text, span))).toEqual(span);
  });
});

it('자료 목록은 저장 표기로 적은 링크도 센다', () => {
  const read = (text: string, of: Uri = uri) =>
    readLibrary(of, text, [], { citation: () => undefined, file: (target) => `${target}.md` }).map(({ key, uses }) => [key, ...uses.map((use) => use.text)]);
  expect(read('[[첫째]] [wikilink target="첫째" label="보일 글"] [[둘째#가|별명]] [논문](#cite-abc?p=1) [웹](https://a.b/c) `[[코드]]` [[글]]\n\n:::documentEmbed {target="셋째"} :::\n')).toEqual([
    ['found:첫째.md', '첫째', '보일 글'],
    ['found:둘째.md', '별명'],
    ['found:abc', '논문'],
    ['found:https://a.b/c', '웹'],
    ['found:셋째.md', '셋째'],
  ]);
  expect(read('[[첫째|별명]] 과 [웹](https://a.b)', '일.outline')).toEqual([['found:첫째.md', '별명'], ['found:https://a.b', '웹']]);
});

it('안내서는 같은 뜻의 다른 표기도 알려 준다', () => {
  const guide = new Map(describeEditor('md').map(({ name, use }) => [name, use]));
  expect(guide.get('hashtag')).toContain('`#여행/일본`');
  expect(guide.get('wikilink')).toContain('`[[문서#제목|보일 글]]`');
  expect(guide.get('paragraph')).not.toContain('이 모양도');
});
