import type { ReactNode } from 'react';
import type { GroupId } from './groups';

export interface SpecRow {
  name: string;
  type: string;
  defaultValue?: string;
  description: string;
}

export interface WorkspacePageMeta {
  group: GroupId;
  order: number;
  title: string;
  layer: 'demo' | 'common' | 'browser';
  exportPath: string;
  docsUrl?: string;
  description: string;
  spec?: SpecRow[];
  notes?: string[];
  render: (logAction: (msg: string) => void) => ReactNode;
}
