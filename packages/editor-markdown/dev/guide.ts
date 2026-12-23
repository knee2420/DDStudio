import type { Editor } from '@tiptap/core';
import { findRanges, type DocumentTarget, type NewMarker, type ViewTarget } from '../src/index';

/** 에디터 체험(sample.md)의 기능 설명. 위에서부터 번호가 붙는다. 여러 곳에 맞으면 첫 번째에 단다 */
const GUIDE: { at: DocumentTarget | ViewTarget; title: string; text: string }[] = [
  { at: { view: 'properties' }, title: '속성', text: '문서의 정보입니다. 파일 맨 위에 YAML로 저장합니다.' },
  { at: { view: 'outline' }, title: '옆 목차', text: '제목을 누르면 그곳으로 갑니다. 파일에는 없는 화면입니다.' },
  { at: { node: 'toc' }, title: '목차 블록', text: '문서 안에 넣는 목차입니다. 제목을 고치면 따라 바뀝니다.' },
  { at: { heading: '텍스트', node: 'paragraph', quote: '굵게, 기울임, 밑줄, 취소선, 인라인 코드, 링크, 굵게와 기울임' }, title: '글자 서식', text: '글자를 고르고 Ctrl+B처럼 단축키를 누르거나 메뉴에서 입힙니다.' },
  { at: { quote: '이 문장의 글자를 골라 보세요.' }, title: '선택 메뉴', text: '글자를 고르면 위에 뜹니다.' },
  { at: { node: 'paragraph', quote: '문장 속 수식' }, title: '문장 속 수식', text: '글자를 고르고 Ctrl+Shift+E를 누르거나 $$수식$$을 칩니다.' },
  { at: { node: 'blockquote' }, title: '인용', text: '줄 맨 앞에서 >를 치고 한 칸 띄웁니다.' },
  { at: { node: 'horizontalRule' }, title: '구분선', text: '빈 줄에서 ---를 칩니다.' },
  { at: { node: 'callout' }, title: '콜아웃', text: '눈에 띄어야 하는 내용을 담습니다. 종류는 다섯 가지입니다.' },
  { at: { node: 'codeBlock' }, title: '코드 블록', text: '언어를 고르면 색이 나뉩니다. 복사와 줄 바꿈 버튼이 있습니다.' },
  { at: { node: 'blockMath' }, title: '수식 블록', text: '누르면 LaTeX로 고칩니다. 적는 대로 그려집니다.' },
  { at: { node: 'diagram' }, title: '도표', text: '누르면 Mermaid로 고칩니다.' },
  { at: { node: 'columns' }, title: '열 나누기', text: '블록을 옆으로 나란히 둡니다.' },
  { at: { node: 'tabs' }, title: '탭', text: '이름을 두 번 누르면 고칩니다.' },
  { at: { node: 'footnote' }, title: '각주', text: '본문의 번호가 가리키는 내용입니다.' },
  { at: { quote: '편집기가 다루지 않는 HTML은 원문을 지킵니다.' }, title: 'HTML 원문 보존', text: '모르는 표기도 버리지 않고 그대로 저장합니다.' },
  { at: { heading: '목록', node: 'bulletList' }, title: '글머리 기호', text: 'Tab으로 들여 쓰고 Shift+Tab으로 내어 씁니다.' },
  { at: { heading: '목록', node: 'orderedList' }, title: '번호 매기기', text: '줄 맨 앞에서 1.을 치고 한 칸 띄웁니다.' },
  { at: { heading: '목록', node: 'taskList' }, title: '할 일', text: '네모를 누르면 끝난 일이 됩니다.' },
  { at: { node: 'table', quote: '사과' }, title: '표', text: '셀에 커서를 두면 줄과 열을 더하는 버튼이 뜹니다.' },
  { at: { node: 'table', quote: '합친 셀' }, title: '병합과 셀 색', text: 'Markdown 표로 적을 수 없어서 HTML 표로 저장합니다.' },
  { at: { node: 'image' }, title: '이미지', text: '블록으로도, 문장 안에도 넣습니다.' },
  { at: { node: 'youtube' }, title: 'YouTube', text: '주소를 붙여 넣으면 재생 화면이 됩니다.' },
  { at: { node: 'video' }, title: '동영상 파일', text: '문서 곁에 있는 파일을 재생합니다.' },
  { at: { node: 'audio' }, title: '오디오', text: '소리 파일을 재생합니다.' },
  { at: { node: 'pdf' }, title: 'PDF', text: '문서 안에서 바로 읽습니다.' },
  { at: { node: 'bookmark' }, title: '북마크', text: '웹 페이지를 카드로 보여 줍니다.' },
  { at: { node: 'embed' }, title: '임베드', text: '웹 페이지를 통째로 넣습니다.' },
  { at: { heading: '참조', node: 'wikilink' }, title: '페이지 링크', text: '[[를 치면 문서 목록이 뜹니다.' },
  { at: { node: 'paragraph', quote: '에게 맡깁니다.' }, title: '멘션, 날짜, 태그', text: '@를 치면 사람과 에이전트와 날짜, #을 치면 태그 목록이 뜹니다.' },
  { at: { node: 'documentEmbed' }, title: '문서 넣기', text: '다른 문서를 이 문서 안에서 보여 줍니다.' },
  { at: { node: 'syncedBlock' }, title: '동기화 블록', text: '다른 문서의 블록입니다. 여기서 고치면 원본도 바뀝니다.' },
  { at: { node: 'syncedSource' }, title: '동기화 원본', text: '다른 문서에서 가져다 보는 블록입니다.' },
  { at: { quote: '이 줄에 마우스를 올려 보세요.' }, title: '블록 손잡이', text: '모든 블록의 왼쪽에 뜹니다.' },
  { at: { node: 'paragraph', quote: '싶을 때 제안으로 남깁니다.' }, title: '편집 제안', text: '초록은 넣자는 글, 빨강은 지우자는 글입니다.' },
];

/** 이 문서에 달 설명 */
export const guideMarkers = (editor: Editor): NewMarker[] =>
  GUIDE.map(({ at, title, text }) => ({ id: title, title, text, at: 'view' in at ? at : (findRanges(editor, at)[0] ?? at) }));
