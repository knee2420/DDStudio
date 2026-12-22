import type { BlockConfig, BlockSpec, Props } from '@blocknote/core';
import { createReactBlockSpec } from '@blocknote/react';
import type { ComponentType } from 'react';
import type { DocumentEditor } from '../common/DocumentEditor';

export interface BlockViewProps<Config extends BlockConfig> {
  block: { id: string; type: Config['type']; props: Props<Config['propSchema']> };
  editor: DocumentEditor;
  /** 블록의 글이 들어갈 요소 */
  contentRef: (element: HTMLElement | null) => void;
  /** 안의 블록들이 들어갈 요소 (탭, 열처럼 틀만 있는 블록) */
  slotRef: (element: HTMLElement | null) => void;
  /** 다른 프로그램에 붙일 모양(toExternalHTML)에서 하위 블록이 들어갈 요소 */
  childrenRef: (element: HTMLElement | null) => void;
}

/**
 * 블록에 화면을 붙인다 (BlockNote의 createReactBlockSpec). 모양(config)과 규칙(rules)은 common의 것을 그대로 쓴다.
 * 화면에 버튼이나 입력 칸이 있으면 rules에 toExternalHTML도 넣는다. 없으면 복사할 때 버튼의 글자까지 딸려 간다
 */
export function blockWithView<const Config extends BlockConfig>(config: Config, rules: object, View: ComponentType<BlockViewProps<Config>>): BlockSpec {
  const create = createReactBlockSpec as unknown as (config: BlockConfig, implementation: object) => () => BlockSpec;
  return create(config, { ...rules, [config.layoutOnly ? 'renderFrame' : 'render']: View })();
}

/** 블록의 속성을 고친다. 그사이 지워졌으면 하지 않는다 */
export function updateProps(editor: DocumentEditor, id: string, props: Record<string, unknown>): void {
  if (editor.getBlock(id)) editor.updateBlock(id, { props });
}
