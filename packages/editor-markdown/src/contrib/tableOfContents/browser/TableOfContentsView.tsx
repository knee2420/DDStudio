import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { TableOfContentsBlock } from '../common/TableOfContents';
import { HeadingList } from './HeadingList';

const TableOfContentsView = ({ editor }: NodeViewProps) => (
  <NodeViewWrapper className="dd-controls dd-toc">
    <HeadingList editor={editor} />
  </NodeViewWrapper>
);

export const TableOfContentsBlockWithView = TableOfContentsBlock.extend({ addNodeView: () => ReactNodeViewRenderer(TableOfContentsView) });
