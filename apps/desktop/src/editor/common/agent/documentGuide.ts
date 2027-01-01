import type { GuideItem } from 'contracts';
import type { MarkdownSyntax } from 'editor-blocknote';
import { isMarkdown, isOutline } from '../editorRegistry';
import { requireMarkdownEngine } from '../markdownEngine';

const item = (name: string, notation: string, use: string, avoid = '', options: GuideItem['options'] = {}): GuideItem => ({ name, notation, options, use, avoid });

/** 에이전트가 직접 작성하지 않는 내부·제안 표기 (문법 인식은 유지하되 작성 안내서에서는 숨긴다) */
const HIDDEN_FROM_GUIDE = new Set(['comment', 'insertion', 'deletion']);

/** 에이전트에게 전달할 블록별 쓰임새 지침(앱 전용 안내). 문법·속성은 editor-blocknote의 markdownSyntax에서 자동 파생한다 */
const USAGE_HINTS: Readonly<Record<string, { use: string; avoid?: string; extraOptions?: GuideItem['options'] }>> = {
  paragraph: { use: '설명하는 글. 문단 사이는 빈 줄' },
  heading: { use: '글의 뼈대. 한 단계씩 내려간다', avoid: '강조하려고 쓰지 않는다', extraOptions: { level: [1, 2, 3, 4, 5, 6] } },
  quote: { use: '원문을 그대로 옮길 때', avoid: '내 말을 강조할 때' },
  bulletListItem: { use: '차례가 없는 나열. 하위 항목도 개별 `nodeId`로 수정·삭제·이동 가능', avoid: '한 줄뿐일 때, 이어지는 설명일 때' },
  numberedListItem: { use: '차례가 있는 일. 하위 항목도 개별 `nodeId`로 수정·삭제·이동 가능' },
  checkListItem: { use: '할 일과 맡은 사람을 적을 때. 완료 전환은 `replace`/`replaceText`로 `- [x]`를 바꾼다' },
  toggleListItem: { use: '길거나 선택적인 보충 내용을 접어 둘 때. 제목은 `replaceText`로, 안쪽 자식 블록은 개별 `nodeId`로 수정 가능' },
  callout: { use: '꼭 봐야 하는 한 가지. 제목은 `replaceText`로, 안쪽 자식 블록은 개별 `nodeId`로 수정 가능', avoid: '한 화면에 여럿' },
  codeBlock: { use: '코드와 명령어, mermaid 다이어그램', avoid: '글 강조' },
  mermaid: { use: '순서도·구조도 등 다이어그램 코드 블록' },
  mathBlock: { use: '독립된 수식 블록' },
  inlineMath: { use: '문장 안의 짧은 수식' },
  divider: { use: '이야기가 크게 바뀔 때', avoid: '제목 바로 앞뒤' },
  file: { use: '그림·영상·소리·PDF가 아닌 첨부 파일 링크' },
  table: {
    use: '여러 가지를 같은 기준으로 견줄 때. 기존 표를 고칠 때는 `editTable` 연산(setCell/addRow/deleteRow/addColumn/deleteColumn/mergeCells/splitCell/setCellStyle/setHeader)을 쓰면 파이프 표 ↔ HTML <table>을 편집기가 자동 전환한다',
    avoid: '칸에 긴 글이 들 때',
  },
  columns: { use: '둘이나 셋을 나란히 볼 때. 안쪽 `column`과 자식 블록도 개별 수정 가능', avoid: '긴 글' },
  column: { use: '`columns` 안의 개별 열 컨테이너. `width` 비율(%) 지정 가능' },
  tabs: { use: '하나만 골라 보면 되는 내용. 안쪽 `tab`과 자식 블록도 개별 수정 가능', avoid: '모두 읽어야 하는 내용' },
  tab: { use: '`tabs` 안의 개별 탭 컨테이너. 제목은 `replaceText`로 수정 가능' },
  image: { use: '그림. 설명을 꼭 적는다' },
  inlineImage: { use: '문단 중간에 끼워 넣는 작은 이미지' },
  pdf: { use: 'PDF를 문서 안에서 볼 때' },
  youtube: { use: '유튜브 영상을 문서 안에서 볼 때' },
  video: { use: '영상 파일을 문서 안에서 볼 때' },
  audio: { use: '소리 파일을 문서 안에서 볼 때' },
  bookmark: { use: '웹 페이지를 카드로 보여 줄 때' },
  embed: { use: '웹 페이지를 문서 안에 넣을 때' },
  toc: { use: '긴 문서의 맨 앞 목차', avoid: '제목이 셋이 안 될 때' },
  footnote: { use: '근거와 출처. 고칠 때는 `addFootnote`를 쓰면 번호가 저절로 붙는다' },
  footnoteReference: { use: '문장 안의 각주 번호. `addFootnote`로 자동 삽입된다' },
  wikilink: { use: '작업 폴더의 다른 문서로 잇기', avoid: '없는 문서' },
  documentEmbed: { use: '다른 문서의 내용을 그대로 보일 때' },
  syncedSource: { use: '다른 문서에서 참조할 동기화 원본 블록 묶음' },
  syncedBlock: { use: '같은 글을 여러 곳에서 함께 쓸 때. 원본은 `:::syncedSource {#번호}`' },
  mention: { use: '사람 언급' },
  dateMention: { use: '날짜·시각 언급' },
  hashtag: { use: '문장 안의 해시태그' },
  blockId: { use: '특정 블록을 링크로 가리키기 위한 블록 이름 (`^이름`)' },
  textHighlight: { use: '글 안의 형광펜 강조', avoid: '한 문단에 여러 번' },
  underline: { use: '글 안의 밑줄 강조' },
  properties: { use: '문서의 속성(YAML Frontmatter). 고칠 때는 `setProperty`를 쓴다 (value를 null로 주면 삭제)' },
};

function optionsOf(syntax: MarkdownSyntax, extra: GuideItem['options'] = {}): GuideItem['options'] {
  const result: GuideItem['options'] = { ...extra };
  for (const [key, spec] of Object.entries(syntax.attributes ?? {})) {
    if (spec.values && spec.values.length > 0) result[key] = [...spec.values];
    else if (spec.note) result[key] = spec.note;
    else if (spec.required) result[key] = '필수';
    else result[key] = '글자';
  }
  return result;
}

/** `editor-blocknote`의 `markdownSyntax`에서 에이전트 안내서를 자동 생성한다 */
function buildDocumentGuide(): GuideItem[] {
  const { syntax } = requireMarkdownEngine();
  const seen = new Set<string>();
  const items: GuideItem[] = [];
  for (const entry of syntax) {
    if (HIDDEN_FROM_GUIDE.has(entry.name) || seen.has(entry.name)) continue;
    seen.add(entry.name);
    const hint = USAGE_HINTS[entry.name];
    const short = entry.alternates?.length ? ` 이 모양도 같은 것으로 읽는다: ${entry.alternates.map((each) => `\`${each}\``).join(', ')}` : '';
    items.push(item(entry.name, entry.example, `${hint?.use ?? entry.summary ?? entry.title}${short && `.${short}`}`, hint?.avoid ?? '', optionsOf(entry, hint?.extraOptions)));
  }
  return items;
}

const OUTLINE: readonly GuideItem[] = [
  item('bullet', '- 줄\n  - 딸린 줄', '한 줄에 한 가지. 두 칸 들이면 딸린 줄이 된다', '긴 문단'),
  item('todo', '- [ ] 할 일\n- [x] 끝난 일', '할 일. 완료는 `setDone`으로 바꾼다'),
  item('file', '- 설명 ![[그림.png]]', '줄 끝에 그림이나 파일을 붙인다. 작업 폴더의 파일 이름(또는 경로)이나 웹 주소를 적는다'),
  item('divider', '---', '묶음 나누기'),
  item('note', '- 줄\n    덧붙이는 설명', '줄에 딸린 메모. 불릿 없이 더 들여 쓴다'),
  item('node', '[{"id":"","text":"제목","nodeType":"h1","children":[]}]', '제목이나 카드처럼 글로 못 쓰는 줄을 넣을 때. JSON으로 적는다', '보통 줄로 될 때'),
];
const TEXT: readonly GuideItem[] = [item('line', '한 줄', '파일의 글자를 그대로 쓴다. 블록 하나가 한 줄이다')];

/** 에이전트가 쓰기 전에 보는 안내서 */
export function describeEditor(extension: string): readonly GuideItem[] {
  const uri = `x.${extension.replace(/^\./, '').toLowerCase()}`;
  if (isMarkdown(uri)) return buildDocumentGuide();
  return isOutline(uri) ? OUTLINE : TEXT;
}

/** 편집기가 모르는 표기. 있으면 고치다가 잃을 수 있다 */
export function unknownNotations(text: string): string[] {
  const { containers, tags } = requireMarkdownEngine().knownNotations;
  const plain = text.replaceAll(/^(\s*)(`{3,}|~{3,})[\s\S]*?^\s*\2\s*$/gm, '').replaceAll(/`[^`\n]*`/g, '');
  const names = [...plain.matchAll(/^:{3,}\s*([\w-]+)/gm)].map((match) => match[1]!).filter((name) => !containers.includes(name));
  const unknownTags = [...plain.matchAll(/<\/?([a-z][\w-]*)(?=[\s/>])[^>\n]*>/gi)].map((match) => match[1]!.toLowerCase()).filter((name) => !tags.includes(name));
  return [...new Set([...names.map((name) => `:::${name}`), ...unknownTags.map((name) => `<${name}>`)])];
}
