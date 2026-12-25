import { z } from 'zod';
import { defineInteraction } from './interactionRegistry';

/** 기본 내장 1: 도구/작업 승인 (once | task | always | deny) */
export const ApprovalInteraction = defineInteraction({
  kind: 'approval',
  title: '실행 승인',
  description: '외부 상태나 파일을 바꾸기 전에 사용자 허락을 받는다',
  blocking: true,
  payloadSchema: z.object({
    toolName: z.string(),
    summary: z.string(),
    input: z.unknown(),
  }),
  responseSchema: z.object({
    decision: z.enum(['once', 'task', 'always', 'deny']),
  }),
});

/** 기본 내장 2: 구조화된 질문/선택지 (Ask · ACP elicitation 대응) */
export const AskInteraction = defineInteraction({
  kind: 'ask',
  title: '확인 질문',
  description: '모호한 요구사항이나 선택지를 사용자에게 묻는다',
  blocking: true,
  payloadSchema: z.object({
    question: z.string(),
    choices: z.array(z.string()).optional(),
  }),
  responseSchema: z.object({
    answer: z.string(),
  }),
});

/** 도메인 확장 예시 3: 화면 짚기(Mark) — 에이전트가 문서 특정 위치를 짚고 확인을 받는다 */
export const MarkInteraction = defineInteraction({
  kind: 'mark',
  title: '문서 위치 짚기 (Mark)',
  description: '문서·캔버스의 특정 영역에 마크를 남기고 사용자 확인 또는 수정 지시를 받는다',
  blocking: true,
  payloadSchema: z.object({
    uri: z.string(),
    range: z.string(),
    label: z.string(),
    severity: z.enum(['info', 'warning', 'question']).default('question'),
  }),
  responseSchema: z.object({
    action: z.enum(['accept', 'revise', 'dismiss']),
    comment: z.string().optional(),
  }),
});

/** 도메인 확장 예시 4: 근거 제출(Evidence) — 비차단 아티팩트 발행 또는 검증 요청 */
export const EvidenceInteraction = defineInteraction({
  kind: 'evidence',
  title: '근거 수집 · 판정 (Evidence)',
  description: '주장(claim)에 연결된 원문 출처와 신뢰도를 기록한다',
  blocking: false,
  payloadSchema: z.object({
    claimId: z.string(),
    claim: z.string(),
    sourceUri: z.string(),
    excerpt: z.string(),
    confidence: z.number().min(0).max(1),
  }),
  responseSchema: z.object({
    acknowledged: z.boolean().default(true),
  }),
});

export const BUILTIN_INTERACTIONS = [
  ApprovalInteraction,
  AskInteraction,
  MarkInteraction,
  EvidenceInteraction,
] as const;
