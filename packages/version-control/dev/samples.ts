import type { Annotation, FileContent, OutlineNode } from '../src/index';
import { flowAfter, flowBefore } from './pictures';

export type Files = Record<string, FileContent>;

const REQUIREMENTS = `---
title: DDStudio 제품 요구사항
status: draft
owner: 기획팀
tags: [제품, 요구사항]
summary: |
  문서와 에이전트가 함께 일하는
  데스크톱 앱의 첫 버전 범위
---

# DDStudio 제품 요구사항

DDStudio는 문서를 쓰는 사람과 에이전트가 같은 폴더에서 일하는 데스크톱 앱이다. 모든 문서는 사용자의 컴퓨터에 보통 파일로 남는다.

## 배경

문서 도구와 에이전트 도구가 나뉘어 있어 사람들은 글을 복사해 오가며 일한다. 복사하는 동안 원본과 결과가 어긋나고, 무엇이 왜 바뀌었는지 알기 어렵다.

에이전트가 파일을 직접 고치면 빠르지만 결과를 믿기 어렵다. 바뀐 곳을 한눈에 보고 되돌릴 수 있어야 맡길 수 있다.

## 목표

사용자는 에이전트가 고친 내용을 파일마다 확인하고 받거나 되돌린다. 되돌리기는 언제든 할 수 있어야 하며 다른 파일에 영향을 주지 않는다.

첫 버전은 한국어 사용자를 먼저 생각한다. 영어 문구는 함께 준비하되 도움말은 나중에 옮긴다.

자세한 화면 흐름은 [[첫 화면]]에 있고, 이전 논의는 [[옛 계획]]을 본다.

## 범위

첫 버전에 넣을 기능이다.

- 폴더를 열고 파일을 찾는다
- 마크다운 문서를 **읽는 모양 그대로** 편집한다
- 아웃라인을 접고 펼치며 정리한다
  - 항목을 끌어 옮긴다
  - 끝낸 항목을 표시한다
- 에이전트에게 문서를 맡긴다

| 기능 | 담당 | 완료 기준 |
|---|---|---|
| 편집기 | 하늘 | 10만 자 문서에서 끊기지 않는다 |
| 검토 화면 | 지니 | 파일마다 받거나 되돌린다 |
| 검색 | 하늘 | 1초 안에 결과가 나온다 |

## 저장 방식

문서는 저장할 때마다 바로 파일에 쓴다. 저장 중에 앱이 꺼져도 이전 내용이나 새 내용 중 하나는 온전히 남는다.

\`\`\`ts
const saved = await files.writeFile(path, content, {
  expectedVersion: opened.version,
});
\`\`\`

다른 프로그램이 같은 파일을 고쳤으면 덮어쓰지 않고 알린다.

## 측정

- 하루에 한 번 이상 에이전트에게 문서를 맡기는 사용자의 비율
- 맡긴 결과를 되돌린 비율
- 처음 연 뒤 첫 문서를 저장하기까지 걸린 시간

## 하지 않을 것

여러 사람이 동시에 한 문서를 고치는 기능은 첫 버전에 넣지 않는다.

모바일 앱은 만들지 않는다.

## 일정

설계는 12월 안에 끝내고 1월에는 기능을 붙인다. 출시는 2027년 2월 3일이다.
`;

function edit(text: string, pairs: Array<[string, string]>): string {
  for (const [from, to] of pairs) {
    if (!text.includes(from)) throw new Error(`견본에 없는 글: ${from}`);
    text = text.replace(from, () => to);
  }
  return text;
}

const REQUIREMENTS_AFTER = edit(REQUIREMENTS, [
  ['status: draft', 'status: review'],
  ['tags: [제품, 요구사항]', 'tags: [제품, 요구사항, 2027]'],
  ['원본과 결과가 어긋나고, 무엇이 왜 바뀌었는지 알기 어렵다.', '원본과 결과가 어긋나고, 무엇이 왜 바뀌었는지 추적하기 어렵다.'],
  ['파일마다 확인하고 받거나 되돌린다. 되돌리기는', '변경마다 확인하고 받거나 되돌린다.\n\n되돌리기는'],
  ['- 에이전트에게 문서를 맡긴다\n', '- 에이전트에게 문서를 맡긴다\n- 바뀐 곳마다 이유를 보고 되돌린다\n'],
  ['**읽는 모양 그대로** 편집한다', '**보이는 대로** 편집한다'],
  ['| 검토 화면 | 지니 | 파일마다 받거나 되돌린다 |', '| 검토 화면 | 지니 | 변경마다 받거나 되돌린다 |\n| 복원 | 지니 | 어느 시점으로든 돌아간다 |'],
  ['expectedVersion: opened.version,', 'expectedVersion: opened.version,\n  checkpoint: true,'],
  ['다른 프로그램이 같은 파일을 고쳤으면 덮어쓰지 않고 알린다.\n\n', ''],
  ['- 처음 연 뒤 첫 문서를 저장하기까지 걸린 시간\n', ''],
  ['모바일 앱은 만들지 않는다.\n\n', ''],
  ['## 배경\n\n', '## 배경\n\n모바일 앱은 만들지 않는다.\n\n'],
  ['출시는 2027년 2월 3일이다.', '출시는 2027년 2월 3일이며, 2주 전부터 새 기능을 넣지 않는다.'],
]);

const node = (id: string, text: string, children: OutlineNode[] = [], more: Partial<OutlineNode> = {}): OutlineNode => ({ id, text, isFolded: false, nodeType: 'bullet', isCompleted: false, ...more, children });
const outline = (title: string, rootNodes: OutlineNode[]) => `${JSON.stringify({ version: '1.0.0', title, rootNodes }, null, 2)}\n`;
const check = { nodeType: 'checklist' };

const OUTLINE = outline('첫 화면', [
  node('start', '처음 켰을 때', [node('pick', '작업 폴더를 고른다'), node('recent', '최근 폴더 다섯 개를 보여 준다'), node('sample', '견본 폴더를 권한다')]),
  node('main', '기본 배치', [
    node('left', '왼쪽: 파일과 검색'),
    node('center', '가운데: 문서 탭'),
    node('right', '오른쪽: 에이전트 대화', [node('context', '열어 둔 문서를 함께 보낸다'), node('stop', '하던 일을 멈출 수 있다')]),
    node('bottom', '아래: 상태 표시줄'),
  ]),
  node('review', '검토', [node('list', '바뀐 파일 목록', [], check), node('diff', '전과 후를 나란히', [], check), node('undo', '파일마다 되돌리기', [], check)]),
  node('later', '나중에', [node('theme', '테마 고르기'), node('keys', '단축키 바꾸기')]),
]);
const OUTLINE_AFTER = outline('첫 화면과 검토', [
  node('start', '처음 켰을 때', [node('pick', '작업 폴더를 고르거나 끌어다 놓는다'), node('recent', '최근 폴더 다섯 개를 보여 준다'), node('sample', '견본 폴더를 권한다')]),
  node('main', '기본 배치', [
    node('left', '왼쪽: 파일과 검색', [node('keys', '단축키 바꾸기')]),
    node('center', '가운데: 문서 탭'),
    node('right', '오른쪽: 에이전트 대화', [node('context', '열어 둔 문서를 함께 보낸다'), node('stop', '하던 일을 멈출 수 있다')], { isFolded: true }),
  ]),
  node('review', '검토', [
    node('reason', '바꾼 이유 보기', [node('reasonFile', '파일마다'), node('reasonChange', '변경마다')]),
    node('list', '바뀐 파일 목록', [], { ...check, isCompleted: true }),
    node('diff', '전과 후를 나란히', [], check),
    node('undo', '변경마다 되돌리기', [], check),
  ]),
  node('later', '나중에', [node('theme', '테마 고르기')]),
]);

const settings = (more: object) => `${JSON.stringify({ editor: { fontSize: 15, lineHeight: 1.7, spellcheck: true }, panels: [{ id: 'files', side: 'left', width: 250 }, { id: 'agent', side: 'right', width: 360 }], ignore: ['node_modules', '.git'], ...more }, null, 2)}\n`;
const SETTINGS = settings({ autosave: { delay: 1000 } });
const SETTINGS_AFTER = settings({
  editor: { fontSize: 16, lineHeight: 1.7, spellcheck: true },
  panels: [{ id: 'review', side: 'left', width: 300 }, { id: 'files', side: 'left', width: 250 }, { id: 'agent', side: 'right', width: 400 }],
  ignore: ['.checkpoints', 'node_modules', '.git'],
  checkpoints: { keep: 200 },
});

const STRUCTURE = `# 구조

앱은 패키지를 조립해 만든다. 패키지끼리는 서로를 모른다.

## 저장

파일은 \`filesystem\`이 쓰고, 대화 기록은 \`local-store\`가 남긴다. 자세한 까닭은 [[옛 계획]]에 있다.

## 화면

화면은 창 하나에 여러 탭을 둔다. 탭 배치는 끄기 전 모습으로 돌아온다.
`;
const MEETING = `# 12월 회의록

## 12월 3일

참석: 하늘, 지니

- 출시일을 2월 3일로 정했다
- 첫 버전은 윈도우와 맥을 함께 낸다
- 자동 업데이트는 서명 문제를 먼저 푼다

## 12월 10일

참석: 하늘, 지니, 바다

- 에이전트가 고친 파일은 바로 저장한다
- 되돌리기는 파일마다 한다
- 바다가 도움말 초안을 쓴다
`;
const BUILD = `import { build } from 'electron-builder';

const targets = ['win', 'mac'];

export async function release(version: string) {
  for (const target of targets) {
    console.log('build', target, version);
    await build({ config: { buildVersion: version } });
  }
}
`;

/** 에이전트가 손대기 전의 작업 폴더 */
export const workspaceBefore: Files = {
  '기획/제품 요구사항.md': REQUIREMENTS,
  '기획/첫 화면.outline': OUTLINE,
  '기획/회의록.md': MEETING,
  '기획/옛 계획.md': '# 옛 계획\n\n처음에는 웹 앱으로 만들려고 했다.\n\n파일을 직접 다루기 어려워 데스크톱으로 바꿨다.\n',
  '개발/구조.md': STRUCTURE,
  '개발/설정.json': SETTINGS,
  '개발/release.ts': BUILD,
  '그림/흐름.png': flowBefore,
  'README.md': '# 견본 작업 폴더\n\n에이전트가 고치지 않은 파일이다.\n',
};

/** 에이전트가 고친 뒤 */
export const workspaceAfter: Files = {
  'README.md': workspaceBefore['README.md']!,
  '기획/제품 요구사항.md': REQUIREMENTS_AFTER,
  '기획/첫 화면.outline': OUTLINE_AFTER,
  '보관/2026-12 회의록.md': edit(MEETING, [['- 되돌리기는 파일마다 한다', '- 되돌리기는 변경마다 한다']]),
  '기획/출시 점검표.md': '# 출시 점검표\n\n- [ ] 윈도우 설치 파일 서명\n- [ ] 맥 공증\n- [ ] 도움말 초안 확인\n- [ ] 새 컴퓨터에서 처음 켜 보기\n',
  '개발/구조.md': edit(STRUCTURE, [['탭 배치는 끄기 전 모습으로 돌아온다.', '탭 배치는 끄기 전 모습으로 돌아온다. 검토 화면도 탭 하나로 연다.']]),
  '개발/설정.json': SETTINGS_AFTER,
  '개발/release.ts': edit(BUILD, [
    ["const targets = ['win', 'mac'];", "const targets = ['win', 'mac'] as const;"],
    ['    await build({ config: { buildVersion: version } });', '    await build({ config: { buildVersion: version, forceCodeSigning: true } });'],
  ]),
  '그림/흐름.png': flowAfter,
};

/** 에이전트가 적어 둔 이유 */
export const reasons: Annotation[] = [
  { path: '기획/제품 요구사항.md', reason: '12월 10일 회의에서 정한 “변경마다 되돌리기”를 요구사항에 반영했습니다.' },
  { path: '기획/제품 요구사항.md', anchor: '| 복원 |', reason: '복원 담당과 완료 기준이 빠져 있어 더했습니다.' },
  { path: '기획/제품 요구사항.md', anchor: 'status', reason: '검토를 받을 차례라 상태를 바꿨습니다.' },
  { path: '기획/제품 요구사항.md', anchor: '모바일 앱은', reason: '범위를 먼저 알 수 있게 앞으로 옮겼습니다.' },
  { path: '기획/첫 화면.outline', anchor: 'keys', reason: '왼쪽 패널에서 쓰는 단축키라 옮겼습니다.' },
  { path: '기획/옛 계획.md', reason: '지금 계획과 달라 헷갈릴 수 있어 지웠습니다.' },
  { path: '보관/2026-12 회의록.md', reason: '지난달 회의록을 보관 폴더로 모았습니다.' },
  { path: '개발/설정.json', anchor: 'editor.fontSize', reason: '긴 문서를 읽기 편하게 키웠습니다.' },
  { path: '그림/흐름.png', reason: '검토 단계를 그림에 넣었습니다.' },
];

/** 칸 안의 쉼표, 새 열, 고친 칸, 지운 행, 새 행이 모두 있는 표 */
export const csvBefore = '이름,역할,시간\n하늘,기획,10\n지니,"디자인, 검수",8\n바다,개발,20\n구름,개발,16\n';
export const csvAfter = '이름,역할,시간,비고\n하늘,기획,12,\n지니,"디자인, 검수",8,1월 휴가\n구름,개발,16,\n노을,운영,5,새로 옴\n';
