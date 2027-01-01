import { Pressable } from 'design-kit/core/inputs/pressable';
import type { Anchor, Uri } from 'contracts';
import { useEffect } from 'react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { isOutline } from '../../../../editor/common/editorRegistry';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ICitationsService } from '../../citations/common/citations';
import { ILibraryService, ShowLibrary } from '../common/library';
import { useAnchorPlaces } from '../../../../editor/browser/useAnchorRanges';

/** 서재에서 가리키고 있는 자료가 본문에 쓰인 자리 */
export const litEntry = new ObservableValue<{ uri: Uri; anchors: readonly Anchor[] } | null>(null);
const NONE: readonly Anchor[] = [];

export function LibraryLayer({ model, view }: DocumentLayerProps) {
  const lit = useObservable(litEntry);
  const places = useAnchorPlaces(view, lit?.uri === model.uri ? lit.anchors : NONE);
  useEffect(() => {
    const shown = setHighlight('app-library', view, places.flatMap((place) => place?.range ?? []));
    return () => shown.dispose();
  }, [view, places]);
  return null;
}

/** 아웃라인 끝의 참고 자료. 이 아웃라인에 담아 둔 인용 */
export function OutlineReferences({ model }: DocumentLayerProps) {
  const commands = useService(ICommandService);
  const sources = useObservable(useService(ILibraryService).all).filter((source) => source.uri === model.uri && source.kind === 'citation');
  const citations = useService(ICitationsService);
  if (!isOutline(model.uri) || sources.length === 0) return null;
  return (
    <section aria-label="참고 자료">
      <h4>참고 자료</h4>
      {sources.map(({ documentSourceId, citationId, title }) => {
        const found = citationId ? citations.find(citationId) : undefined;
        return <Pressable key={documentSourceId} variant="text" onClick={() => commands.run(ShowLibrary)}>{found?.authors.length ? `${found.authors[0]!.family}${found.authors.length > 1 ? ' 외' : ''}${found.year ? ` (${found.year})` : ''} — ` : ''}{title}</Pressable>;
      })}
    </section>
  );
}
