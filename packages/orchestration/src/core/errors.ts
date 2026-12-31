import type { PlanIssue, StepFailure } from './types';

/** 시작할 수 없는 계획. 아무 일도 시작하지 않았다 */
export class PlanError extends Error {
  constructor(readonly issues: PlanIssue[]) {
    super(issues.map((issue) => issue.message).join('\n'));
    this.name = 'PlanError';
  }
}

/** 일이 실패한 까닭. run이 이것을 던지면 code와 detail이 그대로 남는다 */
export class StepError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = 'StepError';
  }
}

export function toFailure(error: unknown): StepFailure {
  if (error instanceof StepError) return { code: error.code, message: error.message, ...(isJson(error.detail) ? { detail: error.detail } : {}) };
  return { code: 'failed', message: error instanceof Error ? error.message : String(error) };
}

/** 디스크에 적었다 읽어도 그대로인 값인지 */
export function isJson(value: unknown, above: readonly unknown[] = []): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || above.includes(value)) return false;
  const next = [...above, value];
  if (Array.isArray(value)) return value.every((item) => isJson(item, next));
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== null && Object.getPrototypeOf(proto) !== null) return false;
  // 값이 undefined인 칸은 적을 때 사라질 뿐이다
  return Object.values(value).every((item) => item === undefined || isJson(item, next));
}
