import type { ContextItem, DocumentSource } from 'contracts';
import { z } from 'zod';
import { useObservable } from '../../../../base/browser/useObservable';
import { combineObservables } from '../../../../base/common/observable';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { ILibraryService } from '../../../../workbench/contrib/library/common/library';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { registerContextSource } from '../../../browser/contextSources';
import { createContextItem } from '../../../services/contextSources/common/contextSources';
import { ChoiceList, type Choices } from './choices';

const Library = z.enum(['on', 'off']);
type Library = z.infer<typeof Library>;
const LIBRARY: Choices<Library> = {
  on: { label: '서재의 근거도', detail: '지금 문서의 서재에서 체크한 자료를 재료로 먼저 봅니다' },
  off: { label: '서재 안 봄', detail: '체크한 자료를 따로 알리지 않습니다' },
};
const MAX_EXCERPT = 1500;
/** 가리킬 파일이나 따온 글이 있는 것만. 웹 링크와 서지만 있는 것은 읽을 것이 없다 */
const includedOf = (all: readonly DocumentSource[], uri: string | null): DocumentSource[] => all.filter((source) => source.uri === uri && source.included && (source.fileUri !== null || source.sourceId !== null || source.excerpt !== ''));
const sourcesOf = (accessor: ServicesAccessor): DocumentSource[] => (accessor.get(IEntitlementService).has('library') ? includedOf(accessor.get(ILibraryService).all.get(), accessor.get(IEditorService).active.get()?.uri ?? null) : []);

function toItem(source: DocumentSource): ContextItem {
  const target = { uri: source.fileUri, sourceId: source.sourceId, snapshotId: null, anchor: source.anchor, label: source.title };
  if (target.uri === null && target.sourceId === null) return { ...createContextItem({ kind: 'selection', role: 'material', target }), preview: source.excerpt.slice(0, MAX_EXCERPT) };
  return createContextItem({ kind: target.sourceId !== null ? 'source' : 'file', role: 'material', target });
}
let changes: ReturnType<typeof combineObservables> | undefined;
registerContextSource<Library>({
  id: 'library', title: '서재', detail: '지금 문서의 서재에서 체크한 자료를 근거로 줍니다', icon: 'library', order: 25,
  schema: Library,
  initial: 'on',
  changes: (accessor) => (changes ??= combineObservables([accessor.get(ILibraryService).all, accessor.get(IEditorService).active], (...values: unknown[]) => values)),
  summarize: (accessor, value) => (value === 'off' ? '서재 안 봄' : `서재 ${sourcesOf(accessor).length}개`),
  isActive: (accessor, value) => value === 'on' && sourcesOf(accessor).length > 0,
  Panel: ({ value, onChange }) => {
    const all = useObservable(useService(ILibraryService).all);
    const uri = useObservable(useService(IEditorService).active)?.uri ?? null;
    return <><ChoiceList label="서재" choices={LIBRARY} value={value} onChange={onChange} /><ul className="app-context-list">{includedOf(all, uri).map((source) => <li key={source.documentSourceId}><span>{source.title}</span></li>)}</ul></>;
  },
  resolve: (accessor, value) => ({
    items: value === 'off' ? [] : sourcesOf(accessor).map(toItem),
  }),
});
