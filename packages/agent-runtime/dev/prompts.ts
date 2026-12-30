// 앱이 정하는 말의 본보기. 패키지의 src에는 두지 않는다
import type { ReActTurn, SkillUpAdvice, SkillUpOptions } from '../src/index';

const PROTOCOL = `너는 구조화 ReAct 에이전트다. 매 턴 JSON 객체 하나만 출력한다.
형식: {"thought": "<관찰 근거 판단, 3문장 이내>", "action": "<도구 이름>", "args": {<도구 인자>}}
규칙:
- 아래 목록에 있는 도구만 한 턴에 하나씩 호출한다.
- 실행하지 않은 결과를 사실처럼 쓰지 않는다.
- 작업을 끝내려면 terminal 도구("finish")를 호출한다.`;

export const writeReActPrompt = ({ task, tools, skill, history, step, maxSteps, remainingSeconds }: ReActTurn): string =>
  [
    PROTOCOL,
    ...(skill ? [skill] : []),
    `# 도구\n${tools.map(({ name, description }) => `- ${name}: ${description}`).join('\n')}`,
    `# 과제\n${task}`,
    `# 지금까지의 기록\n${history || '(아직 없음)'}`,
    `# 이번 턴\nstep ${step} / 최대 ${maxSteps}, 남은 시간 약 ${remainingSeconds}초. JSON 하나만 출력.`,
  ].join('\n\n');

const ADVICE: Readonly<Record<string, SkillUpAdvice>> = {
  missing_citation: { id: 'citation', reason: '출처 누락 실패가 반복됨 → 근거 검증 지침 강화', systemPromptAppend: '모든 핵심 주장에는 반드시 파일 경로와 줄 번호 또는 근거 ID를 함께 명시한다.' },
  slow_or_bloated: { id: 'fast-model', reason: '토큰/지연 과다 → 경량 고속 모델(gemini-4-hydrogen)로 최적화', preferredModel: 'gemini-4-hydrogen' },
  hallucinated_tool: { id: 'read-only', reason: '허용되지 않은 도구 호출 시도 → 읽기 전용 도구 정책 고정', toolPolicy: { allowWrite: false } },
};
/** 실패 이름마다 하나씩. 까닭 없이 점수만 낮으면 스스로 점검하게 한다 */
export const adviseSkillUp: SkillUpOptions['advise'] = ({ topFailureTags, avgScore }) => {
  const known = topFailureTags.flatMap(({ tag }) => ADVICE[tag] ?? []);
  if (known.length > 0 || avgScore >= 0.8) return known;
  return [{ id: 'checklist', reason: `평균 점수(${avgScore})가 0.8 미만 → 출력 전 자체 검증 단계 추가`, systemPromptAppend: '최종 응답 전 요구사항 충족 여부와 근거 정확도를 1회 자체 점검한다.' }];
};

export const QUICK_ACTIONS = [
  { id: 'summarize', label: '요약', instruction: '선택한 영역의 핵심 내용만 간결하게 요약해 줘' },
  { id: 'polish', label: '다듬기', instruction: '선택한 영역의 문장과 흐름을 더 명확하고 자연스럽게 다듬어 줘' },
  { id: 'evidence', label: '근거 보강', instruction: '선택한 영역의 주장에 맞는 리소스 근거와 출처를 확인해 보강해 줘' },
  { id: 'expand', label: '확장', instruction: '선택한 영역의 내용을 맥락에 맞게 더 구체적으로 확장해 줘' },
  { id: 'translate', label: '영문 번역', instruction: '선택한 영역을 자연스러운 영어로 번역해 줘' },
];
