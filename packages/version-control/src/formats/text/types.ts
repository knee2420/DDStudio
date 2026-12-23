import type { DiffTools } from '../../contract/types';

export interface TextBlock {
  kind: 'paragraph' | 'heading' | 'listItem' | 'quote' | 'code' | 'table' | 'container' | 'html' | 'rule' | 'line';
  /** 줄바꿈을 \n으로 맞춘 글. 뒤의 빈 줄은 빠져 있다 */
  text: string;
  /** 1부터 센 첫 줄과 마지막 줄 */
  startLine: number;
  endLine: number;
}

/** 앞뒤를 나란히 놓은 한 줄. change가 null이면 그대로인 곳 */
export interface TextRow {
  change: string | null;
  before: TextBlock | null;
  after: TextBlock | null;
}

export interface PropertyRow {
  change: string | null;
  key: string;
  before?: unknown;
  after?: unknown;
}

export interface TextBody {
  type: 'document' | 'text';
  before: string;
  after: string;
  rows: TextRow[];
  properties: PropertyRow[];
  inline: DiffTools['inline'];
}
