import type { GuideItem } from 'contracts';
import { isMarkdown, isOutline } from './editorRegistry';

const item = (name: string, notation: string, use: string, avoid = '', options: GuideItem['options'] = {}): GuideItem => ({ name, notation, options, use, avoid });

/** 편집기가 아는 `:::` 이름. 여기 없는 것이 문서에 있으면 고치지 않고 알린다 */
const CONTAINERS = ['callout', 'columns', 'column', 'tabs', 'tab', 'audio', 'pdf', 'video', 'youtube', 'documentEmbed', 'bookmark', 'embed', 'syncedBlock', 'syncedSource', 'toc'];
const TAGS = ['table', 'thead', 'tbody', 'tr', 'th', 'td', 'br', 'u', 'sub', 'sup', 'mark', 'span', 'kbd'];

/** 문서에 쓰는 블록과 표기. editor-blocknote가 읽고 쓰는 것과 같다 */
const DOCUMENT: readonly GuideItem[] = [
  item('paragraph', '글을 그냥 쓴다. 문단 사이는 빈 줄', '설명하는 글'),
  item('heading', '# 제목 1\n## 제목 2\n### 제목 3', '글의 뼈대. 한 단계씩 내려간다', '강조하려고 쓰지 않는다', { level: [1, 2, 3, 4, 5, 6] }),
  item('bulletList', '- 첫째\n- 둘째\n  - 안쪽', '차례가 없는 나열', '한 줄뿐일 때, 이어지는 설명일 때'),
  item('numberedList', '1. 첫째\n2. 둘째', '차례가 있는 일'),
  item('taskList', '- [ ] 할 일\n- [x] 끝난 일', '할 일과 맡은 사람을 적을 때'),
  item('quote', '> 옮긴 글', '원문을 그대로 옮길 때', '내 말을 강조할 때'),
  item('callout', ':::callout {type="note" title="제목"}\n\n내용\n\n:::', '꼭 봐야 하는 한 가지', '한 화면에 여럿', { type: ['note', 'tip', 'info', 'warning', 'danger', 'success', 'question'], title: '비워도 된다' }),
  item('divider', '---', '이야기가 크게 바뀔 때', '제목 바로 앞뒤'),
  item('table', '| 이름 | 값 |\n| :-- | --: |\n| 하나 | 1 |', '여러 가지를 같은 기준으로 견줄 때', '칸에 긴 글이 들 때', { align: [':--', ':-:', '--:'] }),
  item('mergedTable', '<table>\n<tr>\n<th colspan="2">\n\n합친 칸\n\n</th>\n</tr>\n<tr>\n<td data-color="yellow">\n\n하나\n\n</td>\n<td>\n\n둘\n\n</td>\n</tr>\n</table>', '칸을 합치거나 칸에 색을 넣을 때', '보통 표로 될 때', { colspan: '수', rowspan: '수', 'data-color': ['yellow', 'red', 'green', 'blue', 'gray'] }),
  item('columns', ':::columns\n\n:::column\n\n왼쪽\n\n:::\n\n:::column\n\n오른쪽\n\n:::\n\n:::', '둘이나 셋을 나란히 볼 때', '긴 글'),
  item('tabs', ':::tabs\n\n:::tab {title="첫째"}\n\n내용\n\n:::\n\n:::tab {title="둘째"}\n\n내용\n\n:::\n\n:::', '하나만 골라 보면 되는 내용', '모두 읽어야 하는 내용', { title: '탭의 이름' }),
  item('code', '```js\nconst a = 1;\n```', '코드와 명령어', '글 강조'),
  item('image', '![그림 설명](그림.png)', '그림. 설명을 꼭 적는다'),
  item('video', ':::video {src="영상.mp4"} :::\n\n:::youtube {src="https://www.youtube.com/watch?v=..." width="640" height="480" start="0"} :::', '영상'),
  item('audio', ':::audio {src="소리.wav" controls preload="metadata"} :::', '소리'),
  item('pdf', ':::pdf {src="보고서.pdf"} :::', 'PDF를 문서 안에서 볼 때'),
  item('tableOfContents', ':::toc :::', '긴 문서의 맨 앞', '제목이 셋이 안 될 때'),
  item('footnote', '본문[^1]\n\n[^1]: 출처', '근거와 출처. 고칠 때는 `addFootnote`를 쓰면 번호가 저절로 붙는다'),
  item('wikilink', '[wikilink target="문서 이름" heading="제목" label="보일 글"]', '작업 폴더의 다른 문서로 잇기', '없는 문서', { heading: '비워도 된다', label: '비워도 된다' }),
  item('documentEmbed', ':::documentEmbed {target="문서 이름" heading="제목"} :::', '다른 문서의 내용을 그대로 보일 때', '', { heading: '비워도 된다' }),
  item('bookmark', ':::bookmark {url="https://…" title="제목" description="설명"} :::', '웹 페이지를 카드로'),
  item('syncedBlock', ':::syncedBlock {target="문서 이름" block="번호"} :::', '같은 글을 여러 곳에서 함께 쓸 때. 원본은 `:::syncedSource {#번호}`'),
  item('mention', '[@ id="hong" label="홍길동"]\n[date date="2026-12-22" time="09:00"]\n[tag name="여행/일본"]', '사람, 날짜, 태그', '', { time: '비워도 된다' }),
  item('properties', '---\n제목: 보고서\n---', '문서의 속성. 고칠 때는 `setProperty`를 쓴다'),
  item('inline', '**굵게** *기울임* ~~지움~~ `코드` [글](주소)', '글 안의 강조', '한 문단에 여러 번'),
];
const OUTLINE: readonly GuideItem[] = [
  item('bullet', '- 줄\n  - 딸린 줄', '한 줄에 한 가지. 두 칸 들이면 딸린 줄이 된다', '긴 문단'),
  item('todo', '- [ ] 할 일\n- [x] 끝난 일', '할 일. 완료는 `setDone`으로 바꾼다'),
  item('divider', '---', '묶음 나누기'),
  item('note', '- 줄\n    덧붙이는 설명', '줄에 딸린 메모. 불릿 없이 더 들여 쓴다'),
  item('node', '[{"id":"","text":"제목","nodeType":"h1","children":[]}]', '제목이나 카드처럼 글로 못 쓰는 줄을 넣을 때. JSON으로 적는다', '보통 줄로 될 때'),
];
const TEXT: readonly GuideItem[] = [item('line', '한 줄', '파일의 글자를 그대로 쓴다. 블록 하나가 한 줄이다')];

/** 에이전트가 쓰기 전에 보는 안내서 */
export function describeEditor(extension: string): readonly GuideItem[] {
  const uri = `x.${extension.replace(/^\./, '').toLowerCase()}`;
  if (isMarkdown(uri)) return DOCUMENT;
  return isOutline(uri) ? OUTLINE : TEXT;
}

/** 편집기가 모르는 표기. 있으면 고치다가 잃을 수 있다 */
export function unknownNotations(text: string): string[] {
  const plain = text.replaceAll(/^(\s*)(`{3,}|~{3,})[\s\S]*?^\s*\2\s*$/gm, '').replaceAll(/`[^`\n]*`/g, '');
  const names = [...plain.matchAll(/^:{3,}\s*([\w-]+)/gm)].map((match) => match[1]!).filter((name) => !CONTAINERS.includes(name));
  const tags = [...plain.matchAll(/<\/?([a-z][\w-]*)(?=[\s/>])[^>\n]*>/gi)].map((match) => match[1]!.toLowerCase()).filter((name) => !TAGS.includes(name));
  return [...new Set([...names.map((name) => `:::${name}`), ...tags.map((name) => `<${name}>`)])];
}
