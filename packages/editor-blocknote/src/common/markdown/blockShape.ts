import type { JSONContent } from '@tiptap/core';

/**
 * 편집기의 블록 하나를 펴서 적은 것.
 * BlockNote의 문서는 블록마다 상자(blockContainer)를 두고 그 안에 글과 하위 블록을 따로 담는다. 저장 모양과 옮길 때는 상자를 뺀 이 모양을 쓴다.
 */
export interface BlockShape {
  type: string;
  props?: Record<string, unknown>;
  /** 글. 표는 줄들이다 */
  content?: JSONContent[];
  /** 하위 블록 */
  children?: BlockShape[];
}

/** 저장 모양을 읽는 중에 쓰는 것 */
export interface Reading {
  blocks: (nodes: JSONContent[] | undefined) => BlockShape[];
  inline: (nodes: JSONContent[] | undefined) => JSONContent[];
  /** 첫 문단은 블록의 글로, 나머지는 하위 블록으로 나눈다 */
  body: (nodes: JSONContent[] | undefined) => Pick<BlockShape, 'content' | 'children'>;
  /** 노드 하나를 Markdown 원문으로 */
  markdown: (node: JSONContent) => string;
}

/** 저장 모양으로 쓰는 중에 쓰는 것 */
export interface Writing {
  blocks: (shapes: BlockShape[] | undefined) => JSONContent[];
  inline: (nodes: JSONContent[] | undefined) => JSONContent[];
  /** body의 반대 */
  body: (shape: BlockShape) => JSONContent[];
}

/** 이름이 같으면 저절로 옮겨진다. 이름이나 모양이 다른 것만 적는다 */
export interface StorageRules {
  /** 저장 노드의 이름마다 읽는 법. null이면 다음 규칙으로 넘긴다 */
  read?: Record<string, (node: JSONContent, to: Reading) => BlockShape[] | null>;
  /** 블록의 이름마다 쓰는 법 */
  write?: Record<string, (block: BlockShape, to: Writing) => JSONContent>;
  /** 문장 안에 들어가는 것의 이름. 저장 이름 → 편집기 이름 */
  inlineNames?: Record<string, string>;
}
