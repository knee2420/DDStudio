export interface ScenarioInfo {
  id: string;
  /** 이 패키지가 맡은 역할 */
  role: string;
  title: string;
  /** 실제로 언제 생기는 일인지 */
  why: string;
  /** 미리 준비한 상황 */
  setup: string;
}
export interface Check {
  expected: string;
  actual: string;
  pass: boolean;
}
export interface ScenarioResult {
  id: string;
  pass: boolean;
  ms: number;
  checks: Check[];
  events: string[];
}
