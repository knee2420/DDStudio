import { SearchView as SearchPanel } from 'navigator/react';
import type { SearchProvider } from 'navigator';
import { useMemo } from 'react';
import { baseName, parentOf } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { useObservable } from '../../../../base/browser/useObservable';
import { MARKDOWN_DRAG_TYPE } from '../../../../editor/browser/documentDrops';
import { headingOf, linkToDocument } from '../../../services/files/common/documentLinks';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { asked } from '../common/search';
import { OpenDocument } from '../../../services/editor/common/editorService';
import { ISearchIndexService } from '../../../services/searchIndex/common/searchIndex';

const HINT = '여러 낱말은 모두 든 글만 찾습니다. -뺄말  "그대로"  tag:태그  path:폴더  file:이름';

/** 작업 폴더 전체에서 글 찾기 */
export function SearchView() {
  const index = useService(ISearchIndexService);
  const commands = useService(ICommandService);
  const documents = useService(IDocumentIndex);
  const request = useObservable(asked);
  const provider = useMemo<SearchProvider>(
    () => ({
      async search({ text, caseSensitive }, signal) {
        const { groups, truncated } = await index.query({ text, matchCase: caseSensitive }, signal);
        return { truncated, groups: groups.map(({ uri, matches }) => ({ id: uri, label: baseName(uri), detail: parentOf(uri), matches })) };
      },
    }),
    [index],
  );
  return (
    <div className="app-fill">
      <SearchPanel
        provider={provider}
        request={request}
        hint={HINT}
        onDragOut={(group, match, data) => data.setData(MARKDOWN_DRAG_TYPE, linkToDocument(documents, group.id, match ? headingOf(match.text) : null))}
        onOpen={(group, match) => {
          // 찾은 글이 없이 파일만 맞은 줄이면 문서만 연다
          if (match.ranges.length === 0) return commands.run(OpenDocument, { target: { uri: group.id, sourceId: null, anchor: null } });
          const [start, end] = match.ranges[0] ?? [0, match.text.length];
          const { text } = match;
          commands.run(OpenDocument, { target: { uri: group.id, sourceId: null, anchor: { kind: 'quote', exact: text.slice(start, end), prefix: text.slice(Math.max(0, start - 24), start), suffix: text.slice(end, end + 24) } } });
        }}
      />
    </div>
  );
}
