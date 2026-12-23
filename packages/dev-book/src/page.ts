import type { ReactNode } from 'react';

export interface SpecRow {
  name: string;
  type: string;
  description: string;
}

/** dev/pages/*.page.tsx 한 파일이 내보내는 것 */
export interface BookPage {
  /** 사이드바 묶음 이름. 같은 이름끼리 모인다 */
  group: string;
  order: number;
  title: string;
  badge: string;
  /** 이 화면이 보여 주는 출구 (예: process-host/node) */
  exportPath: string;
  description: string;
  spec?: SpecRow[];
  render: (logAction: (message: string) => void) => ReactNode;
}
