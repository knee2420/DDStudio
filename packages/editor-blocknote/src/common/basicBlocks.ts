import {
  createBulletListItemBlockSpec,
  createCodeBlockSpec,
  createDividerBlockSpec,
  createFileBlockSpec,
  createHeadingBlockSpec,
  createNumberedListItemBlockSpec,
  createParagraphBlockSpec,
  createQuoteBlockSpec,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from '@blocknote/core';
import type { JSONContent } from '@tiptap/core';
import type { Contribution } from './DocumentEditor';
import type { BlockReading } from './markdownSyntax';
import { LISTS, paragraph } from './markdown/BlockConverter';
import type { BlockShape, Reading, Writing } from './markdown/blockShape';
import { escape, rawBlock, rawInline } from './rawBlocks';

const { bold, italic, underline, strike, code } = defaultStyleSpecs;

/** 목록은 종류가 달라도 항목 하나하나를 같은 이름으로 읽는다 */
export const LIST_ITEM: BlockReading = { type: 'listItem', title: '목록', holdsBlocks: true, role: 'listItem' };

/** 바탕 블록과 서식 (BlockNote의 기본 블록). 기능(contrib)은 여기에 더해진다 */
export const basicBlocks: Contribution = {
  name: 'basicBlocks',
  syntax: [
    {
      name: 'paragraph',
      title: '텍스트 블록',
      kind: 'block',
      block: { title: '본문', role: 'paragraph' },
      summary: '기본 본문 문단입니다. 인라인 서식과 링크는 그대로 저장되지만, 정렬·블록 색상·일반 문단 들여쓰기는 저장되지 않아 정리 대상입니다.',
      example: '**굵게** *기울임* <u>밑줄</u> ~~취소선~~ `코드` ==형광펜== [링크](https://example.com)',
      capabilities: [
        { menu: 'selection', label: '블록 전환 (T 본문)', markdown: '# 제목, - 목록, > 인용 등', status: 'saved', note: '전환한 각 블록의 Markdown 문법으로 저장' },
        { menu: 'selection', label: '인라인 서식 5종 (B I U S <>)', markdown: '**굵게** *기울임* <u>밑줄</u> ~~취소선~~ `코드`', status: 'saved', note: '표준 Markdown + <u> 태그로 왕복 저장' },
        { menu: 'selection', label: '링크', markdown: '[글자](주소)', status: 'saved', note: '표준 Markdown 링크로 저장' },
        { menu: 'selection', label: '형광펜', prop: 'textHighlight', markdown: '==글자==', status: 'saved', note: '확장 문법으로 왕복 저장' },
        { menu: 'selection', label: '마커 달기 (◎)', markdown: '별도 마커 저장소', status: 'saved', note: '본문 원문을 건드리지 않고 마커 데이터로 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기 (버튼 · Tab)', markdown: '목록 · 인용 · 콜아웃 · 토글 · 각주', status: 'conditional', note: '왼쪽의 블록 아래로 들어갈 때만 저장됨. 문단·제목 아래로 들여 쓰면 다시 열 때 풀림' },
        { menu: 'selection', label: '좌 · 중 · 우 정렬', prop: 'textAlignment', status: 'unsaved-ui', note: '상단 툴바에 버튼이 켜져 있지만 .md에 저장 안 됨 (다시 열면 왼쪽 정렬로 초기화)' },
        { menu: 'block', label: '전환', markdown: '# 제목, - 목록, > 인용 등', status: 'saved', note: '다른 블록 종류로 전환해 저장' },
        { menu: 'block', label: '복제 · 삭제', status: 'saved', note: '블록 단위 복제·삭제 반영' },
        { menu: 'block', label: '형광펜', prop: 'textHighlight', markdown: '==글자==', status: 'saved', note: '블록 전체 글자에 형광펜 적용' },
        { menu: 'block', label: '마커 달기 (◎)', markdown: '별도 마커 저장소', status: 'saved', note: '블록 단위 마커 연결' },
        { menu: 'block', label: '색깔', prop: 'textColor · backgroundColor', status: 'unsaved-ui', note: '블록 핸들 「색깔」 메뉴에서 바꿀 수 있지만 .md에 저장 안 됨 (다시 열면 초기화)' },
      ],
      unsaved: ['textAlignment', 'textColor', 'backgroundColor'],
    },
    {
      name: 'heading', title: '제목', kind: 'block',
      summary: '제목 1~6단계입니다. 단계는 저장되지만 정렬과 색깔은 저장되지 않습니다.',
      example: '## 제목',
      capabilities: [
        { menu: 'selection', label: '제목 단계 1~6', prop: 'level', markdown: '# ~ ######', status: 'saved', note: '단계만큼 #을 적는다' },
        { menu: 'selection', label: '블록 전환 · 인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '제목 글자에 그대로 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기 (버튼 · Tab)', markdown: '목록 · 인용 · 콜아웃 · 토글 · 각주', status: 'conditional', note: '왼쪽의 블록 아래로 들어갈 때만 저장됨. 문단·제목 아래로 들여 쓰면 다시 열 때 풀림' },
        { menu: 'selection', label: '좌 · 중 · 우 정렬', prop: 'textAlignment', status: 'unsaved-ui', note: '화면은 바뀌지만 .md는 그대로라 다시 열면 왼쪽 정렬' },
        { menu: 'block', label: '전환 · 복제 · 삭제 · 형광펜 · 마커', status: 'saved', note: '제목 단위 조작 반영' },
        { menu: 'block', label: '색깔', prop: 'textColor · backgroundColor', status: 'unsaved-ui', note: '글자색·배경색이 화면에서만 바뀌고 저장 안 됨' },
      ],
      unsaved: ['textAlignment', 'textColor', 'backgroundColor'],
    },
    {
      name: 'quote', title: '인용', kind: 'block',
      summary: '인용 글과 그 안의 블록은 저장되지만 색깔은 저장되지 않습니다. 정렬 버튼은 원래 없습니다.',
      example: '> 인용\n>\n> 이어지는 글',
      capabilities: [
        { menu: 'selection', label: '블록 전환 · 인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '인용 글자에 그대로 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기 (버튼 · Tab)', markdown: '> 를 줄마다 적는다', status: 'saved', note: '인용 안의 블록으로 유지됨' },
        { menu: 'block', label: '전환 · 복제 · 삭제 · 형광펜 · 마커', status: 'saved', note: '인용 단위 조작 반영' },
        { menu: 'block', label: '색깔', prop: 'textColor · backgroundColor', status: 'unsaved-ui', note: '글자색·배경색이 화면에서만 바뀌고 저장 안 됨' },
      ],
      unsaved: ['textColor', 'backgroundColor'],
    },
    {
      name: 'bulletListItem', title: '글머리 목록', kind: 'block', block: LIST_ITEM,
      summary: '글과 하위 항목은 저장되지만 정렬과 색깔은 저장되지 않습니다.',
      example: '- 하나\n  - 둘',
      capabilities: [
        { menu: 'selection', label: '블록 전환 · 인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '항목 글자에 그대로 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기 (버튼 · Tab)', markdown: '두 칸 들여 쓴 -', status: 'saved', note: '하위 항목으로 유지됨' },
        { menu: 'selection', label: '좌 · 중 · 우 정렬', prop: 'textAlignment', status: 'unsaved-ui', note: '화면은 바뀌지만 .md는 그대로라 다시 열면 왼쪽 정렬' },
        { menu: 'block', label: '전환 · 복제 · 삭제 · 형광펜 · 마커', status: 'saved', note: '항목 단위 조작 반영' },
        { menu: 'block', label: '색깔', prop: 'textColor · backgroundColor', status: 'unsaved-ui', note: '글자색·배경색이 화면에서만 바뀌고 저장 안 됨' },
      ],
      unsaved: ['textAlignment', 'textColor', 'backgroundColor'],
    },
    {
      name: 'numberedListItem', title: '번호 목록', kind: 'block', block: LIST_ITEM,
      summary: '글과 시작 번호, 하위 항목은 저장되지만 정렬과 색깔은 저장되지 않습니다.',
      example: '3. 셋째\n4. 넷째',
      capabilities: [
        { menu: 'selection', label: '블록 전환 · 인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '항목 글자에 그대로 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기 (버튼 · Tab)', markdown: '들여 쓴 1.', status: 'saved', note: '하위 항목으로 유지됨' },
        { menu: 'selection', label: '좌 · 중 · 우 정렬', prop: 'textAlignment', status: 'unsaved-ui', note: '화면은 바뀌지만 .md는 그대로라 다시 열면 왼쪽 정렬' },
        { menu: 'block', label: '전환 · 복제 · 삭제 · 형광펜 · 마커', status: 'saved', note: '항목 단위 조작 반영' },
        { menu: 'block', label: '색깔', prop: 'textColor · backgroundColor', status: 'unsaved-ui', note: '글자색·배경색이 화면에서만 바뀌고 저장 안 됨' },
      ],
      unsaved: ['textAlignment', 'textColor', 'backgroundColor'],
    },
    {
      name: 'divider', title: '구분선', kind: 'block',
      summary: '속성이 없는 가로줄입니다.',
      example: '---',
      capabilities: [
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '구분선 단위 조작 반영' },
      ],
    },
    {
      name: 'file', title: '그 밖의 파일', kind: 'block',
      summary: '그림·영상·소리·PDF가 아닌 파일을 끌어 놓으면 생깁니다. 링크로 저장하므로 다시 열면 파일 블록이 아니라 링크가 든 문단입니다.',
      example: '[보고서.hwp](자료/보고서.hwp)',
      reopensAs: 'paragraph',
      capabilities: [
        { menu: 'selection', label: '이름 바꾸기 · 파일 바꾸기', prop: 'name · url', markdown: '[이름](경로)', status: 'saved', note: '링크의 글자와 주소로 저장' },
        { menu: 'selection', label: '캡션', prop: 'caption', status: 'unsaved-ui', note: '적을 수 있지만 저장 안 됨' },
        { menu: 'block', label: '파일 블록 모양', status: 'unsaved-ui', note: '다시 열면 링크가 든 문단으로 바뀜' },
        { menu: 'block', label: '색깔', prop: 'backgroundColor', status: 'unsaved-ui', note: '배경색이 화면에서만 바뀌고 저장 안 됨' },
      ],
      unsaved: ['caption', 'backgroundColor'],
    },
    { name: 'underline', title: '밑줄', kind: 'style', summary: '표준 Markdown에 없는 밑줄은 <u> 태그로 저장합니다.', example: '<u>글자</u>' },
  ],
  blocks: {
    // 어느 파일이든 받는다. 뒤에 오는 이미지, PDF 등이 자기 파일을 먼저 가져가므로 맨 앞에 둔다
    file: createFileBlockSpec(),
    paragraph: createParagraphBlockSpec(),
    heading: createHeadingBlockSpec({ allowToggleHeadings: false }),
    quote: createQuoteBlockSpec(),
    bulletListItem: createBulletListItemBlockSpec(),
    numberedListItem: createNumberedListItemBlockSpec(),
    codeBlock: createCodeBlockSpec({ defaultLanguage: '' }),
    divider: createDividerBlockSpec(),
    rawBlock,
  },
  inlineContents: defaultInlineContentSpecs,
  styles: { bold, italic, underline, strike, code, rawInline, escape },
  storageRules: {
    read: {
      blockquote: ({ content }, to) => [{ type: 'quote', ...to.body(content) }],
      bulletList: ({ content }, to) => readItems('bulletListItem', content, to),
      orderedList: ({ attrs, content }, to) => {
        const [first, ...rest] = readItems('numberedListItem', content, to);
        // 시작 번호와 번호 모양은 첫 항목이 들고 있는다
        return first ? [{ ...first, props: { start: attrs?.start, listType: attrs?.type } }, ...rest] : [];
      },
      horizontalRule: () => [{ type: 'divider' }],
    },
    write: {
      quote: (block, to) => ({ type: 'blockquote', content: to.body(block) }),
      bulletListItem: (block, to) => writeItem('bulletList', block, to),
      numberedListItem: (block, to) => writeItem('orderedList', block, to, { start: block.props?.start, type: block.props?.listType }),
      divider: () => ({ type: 'horizontalRule' }),
      // 파일은 링크로 저장한다. 다시 열면 링크로 보인다
      file: ({ props: { url, name } = {} }) => paragraph(url ? [{ type: 'text', text: String(name || url), marks: [{ type: 'link', attrs: { href: url } }] }] : []),
    },
  },
};

const readItems = (type: string, items: JSONContent[] = [], to: Reading): BlockShape[] => items.map(({ content }) => ({ type, ...to.body(content) }));

const writeItem = (type: string, block: BlockShape, to: Writing, attrs?: Record<string, unknown>): JSONContent => ({
  type,
  attrs,
  content: [{ type: 'listItem', content: itemBody(block, to) }],
});

/** 목록 항목의 내용. 글 없이 하위 목록만 있으면 빈 글을 적어야 두 항목이 한 줄에 겹치지 않는다 */
export function itemBody(block: BlockShape, to: Writing): JSONContent[] {
  const body = to.body(block);
  return LISTS.includes(body[0].type!) ? [paragraph([]), ...body] : body;
}
