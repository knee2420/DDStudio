import type { ReactNode } from 'react';
import type { GroupId } from './groups';

export interface SpecRow {
  name: string;
  type: string;
  description: string;
}

export interface StorePageMeta {
  group: GroupId;
  order: number;
  title: string;
  badge: string;
  exportPath: string;
  description: string;
  spec?: SpecRow[];
  render: (logAction: (msg: string) => void) => ReactNode;
}
