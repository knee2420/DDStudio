import { SearchView as SearchPanel } from 'navigator/react';
import type { SearchProvider } from 'navigator';
import { useMemo } from 'react';
import { baseName, parentOf } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { OpenDocument } from '../../../services/editor/common/editorService';
import { ISearchIndexService } from '../../../services/searchIndex/common/searchIndex';

/** 작업 폴더 전체에서 글 찾기 */
export function SearchView() {
  const index = useService(ISearchIndexService);
  const commands = useService(ICommandService);
  const provider = useMemo<SearchProvider>(
    () => ({
      async search({ text, caseSensitive }, signal) {
        const { groups, truncated } = await index.search({ text, matchCase: caseSensitive }, signal);
        return { truncated, groups: groups.map(({ uri, matches }) => ({ id: uri, label: baseName(uri), detail: parentOf(uri), matches })) };
      },
    }),
    [index],
  );
  return (
    <div className="app-fill">
      <SearchPanel
        provider={provider}
        onOpen={(group, match) => {
          const [start, end] = match.ranges[0] ?? [0, match.text.length];
          const { text } = match;
          commands.run(OpenDocument, { target: { uri: group.id, sourceId: null, anchor: { kind: 'quote', exact: text.slice(start, end), prefix: text.slice(Math.max(0, start - 24), start), suffix: text.slice(end, end + 24) } } });
        }}
      />
    </div>
  );
}
