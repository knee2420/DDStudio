import { approvalOf, executionOf } from '../../../../../platform/agentTasks/common/agentPermissions';
import type { InstructionPart } from '../../../../../platform/agentTrace/common/agentTrace';
import type { Addition, Brief, ContextItem, MarkAnswer, OpenPage, Target, TaskRequest } from 'contracts';

const ROLES: Readonly<Record<ContextItem['role'], string>> = {
  edit: '고칠 곳. 여기만 고친다',
  verify: '확인할 글. 본문은 두고 각주와 제안만 단다',
  reference: '본보기. 모양과 짜임을 따라 한다',
  material: '재료. 읽기만 한다',
  rule: '지킬 규칙. 일하는 내내 지킨다',
};
const READ_ONLY_PERMISSION = '읽기만 허락받았다. 문서를 고치지 않고, 고칠 것이 있으면 말로 알린다.';

function permissionText(request: Pick<TaskRequest, 'permission' | 'execution' | 'approval'>): string {
  if (request.permission === 'read_only') return READ_ONLY_PERMISSION;
  const asking = executionOf(request) === 'ask' ? '파일을 만들거나 옮기는 일은 앱이 사람에게 먼저 묻는다.' : '도구는 묻지 않고 실행된다. 새 문서와 폴더 만들기, 복사, 옮기기는 바로 반영된다.';
  const saving =
    approvalOf(request) === 'review'
      ? `${executionOf(request) === 'auto' ? '고친 글과 그림, 받은 파일, 삭제' : '고친 글과 그림, 받은 파일'}는 사람이 보고 승인해야 작업 폴더에 반영된다. 승인을 기다리지 말고 이어서 일하되, 아직 반영되지 않은 것을 됐다고 알리지 않는다.`
      : '고친 것과 파일은 바로 저장된다. 부탁받은 범위를 더 조심해서 지킨다.';
  return `${asking} ${saving}`;
}

const list = (title: string, lines: readonly string[]): string[] => (lines.length === 0 ? [] : [`## ${title}\n${lines.map((line) => `- ${line}`).join('\n')}`]);
/** 자리는 도구에 그대로 넣을 수 있게 적는다 */
const place = ({ label, uri, sourceId, snapshotId, anchor }: Target): string =>
  [label, ...Object.entries({ uri, sourceId, snapshotId }).flatMap(([key, value]) => (value === null ? [] : [`${key}=${value}`])), ...(anchor === null ? [] : [`anchor=${JSON.stringify(anchor)}`])].join(' · ');
const describeItem = ({ role, target, preview, use, blocks, find }: ContextItem): string =>
  [
    `[${ROLES[role]}] ${place(target)}`,
    ...(use === 'only' ? ['이것만 본다'] : use === 'first' ? ['이것부터 본다'] : []),
    ...(blocks !== null ? [`이어진 블록 ${blocks}개`] : []),
    ...(preview && preview !== target.label ? [`글: ${JSON.stringify(preview)}`] : []),
    ...(find ? [`찾기: ${JSON.stringify(find)}`] : []),
  ].join(' · ');

// 제목은 페이지를 만든 쪽이 적은 것이라 따옴표에 가둔다
const describePage = ({ tabId, title, address, shown }: OpenPage): string => `${shown ? '지금 보는' : '열린'} 웹 탭: ${JSON.stringify(title.slice(0, 120))} · ${address} · tabId=${tabId}. 본문은 web.readTab으로 읽는다`;

/** 규칙 팩의 글 뒤에 활성 스킬, 이 일의 권한, 작업 폴더의 약속을 붙인다. 이으면 지시문이 된다 */
export function describeInstruction(
  rules: readonly { ref: string; text: string }[],
  request: Pick<TaskRequest, 'permission' | 'execution' | 'approval' | 'scope'>,
  workspaceRules: string | null,
  skills: readonly { ref: string; text: string }[] = [],
): InstructionPart[] {
  const { scope } = request;
  const web = { off: '웹은 볼 수 없다.', ask: '웹을 볼 때는 앱이 사람에게 허락을 받는다.', on: '웹을 봐도 된다.' }[scope.web];
  return [
    ...rules.map(({ ref, text }): InstructionPart => ({ source: 'pack', name: ref, text: text.trim() })),
    ...skills.map(({ ref, text }): InstructionPart => ({ source: 'pack', name: ref, text: text.trim() })),
    { source: 'task', name: '이번 일의 권한', text: `## 이번 일의 권한\n- ${permissionText(request)}\n- ${web}${scope.uris.length > 0 || scope.onlyListed ? `\n- 볼 수 있는 곳: ${[...scope.uris, '붙인 것'].join(', ')}. 나머지는 막혀 있다` : ''}` },
    ...(workspaceRules ? [{ source: 'workspace' as const, name: 'AGENT.md', text: `## 이 작업 폴더의 약속\n${workspaceRules}` }] : []),
  ];
}
export const joinInstruction = (parts: readonly InstructionPart[]): string => parts.map(({ text }) => text).join('\n\n');

/** 시킨 말과, 화면에서 함께 짚어 준 것. 본문은 넣지 않는다. 읽는 모습이 보이도록 도구로 읽게 한다 */
export function buildPrompt(request: TaskRequest, progress: string | null): string {
  const { prompt, context, activeDocument, openDocuments, openPages, claimId, previousReview } = request;
  const around = [
    ...list('붙인 것', context.map(describeItem)),
    ...list('화면', [...(activeDocument === null ? [] : [`지금 보는 문서: ${activeDocument}`]), ...openDocuments.filter((uri) => uri !== activeDocument).map((uri) => `열린 문서: ${uri}`), ...openPages.map(describePage)]),
    ...(claimId === null ? [] : [`## 다시 볼 판정\n- claimId=${claimId}. 이 주장 하나만 다시 본다`]),
    ...list('앞서 고친 것에 대한 사람의 답', previousReview.map((review) => JSON.stringify(review))),
    ...(progress === null ? [] : [`## 이어 하기\n멈췄던 일이다. 이미 한 것은 되풀이하지 않고 남은 것부터 한다.\n${progress}`]),
  ];
  return around.length === 0 ? prompt : `${around.join('\n\n')}\n\n## 부탁\n${prompt}`;
}

export function buildBriefPrompt({ goal, look, doneWhen, returns, known }: Brief): string {
  return [`## 맡은 것\n${goal}`, ...list('볼 것', look.map(place)), `## 끝나는 때\n${doneWhen}`, `## 돌려줄 모양\n${returns}`, ...list('이미 아는 것', known)].join('\n\n');
}

export const describeAddition = ({ text, context }: Addition): string => [`사람이 말을 더했다: ${text}`, ...context.map((item) => `- ${describeItem(item)}`)].join('\n');
export const describeMarkAnswer = (answer: MarkAnswer): string => `사람이 표시에 답했다: ${JSON.stringify(answer)}`;
