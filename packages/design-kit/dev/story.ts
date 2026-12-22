import type { ReactNode } from 'react';
import type { GroupId } from './groups';

export interface PropSpecRow {
  name: string;
  type: string;
  defaultValue?: string;
  description: string;
}

export interface ExtensionFeatureRow {
  feature: string;
  status: '기본 포함' | '확장 가능' | '조합 가능';
  provider: string;
  description: string;
}

export interface StoryMeta {
  group: GroupId;
  order: number;
  title: string;
  tier: 'Tier 1' | 'Tier 2' | 'Tier 3';
  basePart: string;
  docsUrl?: string;
  exportPath: string;
  description: string;
  tuningNotes?: string[];
  propsSpec?: PropSpecRow[];
  extensionsSpec?: ExtensionFeatureRow[];
  render: (logAction: (msg: string) => void) => ReactNode;
}
