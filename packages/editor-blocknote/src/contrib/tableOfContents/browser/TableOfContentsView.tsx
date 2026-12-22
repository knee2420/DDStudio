import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { getHeadings, tocConfig } from '../common/TableOfContents';
import { HeadingList } from './HeadingList';

const TableOfContentsView = ({ editor }: BlockViewProps<typeof tocConfig>) => (
  <div className="dd-controls dd-toc">
    <HeadingList editor={editor} />
  </div>
);

/** 다른 프로그램에 붙이면 목록이 된다 */
const TableOfContentsHtml = ({ editor }: BlockViewProps<typeof tocConfig>) => (
  <ul>
    {getHeadings(editor).map(({ id, text }) => (
      <li key={id}>{text}</li>
    ))}
  </ul>
);

export const tocWithView = blockWithView(tocConfig, { toExternalHTML: TableOfContentsHtml }, TableOfContentsView);
