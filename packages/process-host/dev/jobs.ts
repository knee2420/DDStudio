import type { ProcessStatus } from '../src/index';

export interface JobSpec {
  name: string;
  /** normal: 끝까지 간다, dies: 절반에서 죽는다, stubborn: 취소를 무시한다 */
  kind: 'normal' | 'dies' | 'stubborn';
  steps: number;
  stepMs: number;
}
export interface JobView extends JobSpec {
  id: number;
  state: 'waiting' | 'running' | 'done' | 'failed' | 'cancelled' | 'refused';
  step: number;
  worker: number | null;
  message: string;
}
export interface TeamView {
  workers: (ProcessStatus & { busy: boolean })[];
  jobs: JobView[];
}

const job = (name: string, steps = 12, kind: JobSpec['kind'] = 'normal'): JobSpec => ({ name, kind, steps, stepMs: 200 });

/** 한 번에 고르는 준비된 상황 */
export const TEAM_PRESETS = [
  {
    id: 'report',
    title: '조사 보고서를 나눠 쓰기',
    look: '3개씩만 돌고, 하나가 끝나면 줄 서 있던 다음 일이 그 자리에서 시작합니다.',
    size: 3,
    maxQueue: 20,
    jobs: [job('시장 규모 조사', 14), job('경쟁사 정리', 9), job('사용자 인터뷰 요약', 18), job('가격 비교표', 8), job('위험 요소 정리', 12), job('목차와 서론', 10)],
  },
  {
    id: 'one-dies',
    title: '한 에이전트가 도중에 죽기',
    look: '「계약서 분석」만 실패하고 나머지는 계속합니다. 실패한 일은 [다시]로 맡길 수 있습니다.',
    size: 3,
    maxQueue: 20,
    jobs: [job('회의록 요약', 16), job('계약서 분석', 12, 'dies'), job('영수증 분류', 16), job('메일 초안', 10), job('일정 정리', 10)],
  },
  {
    id: 'stubborn',
    title: '취소를 안 듣는 에이전트',
    look: '두 일을 모두 취소해 보세요. 「폴더 정리」는 바로, 「파일 이름 바꾸기」는 1초 뒤 강제로 끝나고, 「번역」은 끝까지 갑니다.',
    size: 3,
    maxQueue: 20,
    jobs: [job('폴더 정리', 80), job('파일 이름 바꾸기', 80, 'stubborn'), job('번역', 40)],
  },
  {
    id: 'crowded',
    title: '한꺼번에 몰리기',
    look: '2개가 돌고 5개가 기다립니다. 나머지 5개는 받지 않고 바로 거절합니다.',
    size: 2,
    maxQueue: 5,
    jobs: Array.from({ length: 12 }, (_, i) => job(`문서 ${i + 1} 색인`, 6)),
  },
];
