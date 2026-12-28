import type { Evaluation } from 'contracts';
import type { ComponentType } from 'react';

/** 평가를 보이는 모습. 요청마다 에이전트가 고른다. 모르는 이름이면 목록으로 */
const views = new Map<string, ComponentType<{ evaluation: Evaluation }>>();
export const registerRoundView = (show: string, component: ComponentType<{ evaluation: Evaluation }>): void => void views.set(show, component);
export const getRoundView = (show: string): ComponentType<{ evaluation: Evaluation }> => views.get(show) ?? views.get('list')!;
