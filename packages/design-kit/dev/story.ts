import type { ReactNode } from 'react';

export const STORY_GROUPS = [
  { id: 'tokens', title: 'Tokens' },
  { id: 'core-inputs', title: 'Core · Inputs' },
  { id: 'core-overlays', title: 'Core · Overlays' },
  { id: 'core-layout', title: 'Core · Layout' },
  { id: 'prose', title: 'Prose (문서 인자)' },
] as const;

export type StoryGroupId = (typeof STORY_GROUPS)[number]['id'];

export type KitPreset = 'default' | 'editorial' | 'compact';

export interface StoryContext {
  kit: KitPreset;
  theme: 'light' | 'dark';
  /** 프리셋·테마·강조색이 바뀔 때마다 올라가는 번호 (StyleSpec 재계산 트리거) */
  revision: number;
  log: (action: string, detail?: string) => void;
}

export interface Story {
  id: string;
  group: StoryGroupId;
  order: number;
  title: string;
  description: string;
  importPath: string;
  render: (context: StoryContext) => ReactNode;
}
