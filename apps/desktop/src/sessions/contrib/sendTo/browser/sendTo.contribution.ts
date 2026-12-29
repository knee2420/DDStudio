import type { Uri } from 'contracts';
import { baseName } from '../../../../base/common/path';
import { readBlocks } from '../../../../editor/common/documentText';
import { applyOperations } from '../../../../editor/common/editOperations';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ILibraryService, nameOf } from '../../../../workbench/contrib/library/common/library';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { registerSendTarget, type SendPlace } from '../../../common/sendTargets';
import { ISectionNotesService } from '../../sectionNotes/common/sectionNotes';
import { IWritingSessions } from '../../inlineWriting/common/writingSessions';
import { toBullets, toSection } from '../common/shapes';

const isWritable = (uri: Uri): boolean => isMarkdown(uri) || isOutline(uri);
/** 쓰고 있는 문서. 원문이나 설정을 보고 있으면 열려 있는 것 가운데 마지막에 본 문서 */
function writingOf(accessor: ServicesAccessor): Uri[] {
  const editors = accessor.get(IEditorService);
  const active = editors.active.get()?.uri;
  if (active && isWritable(active)) return [active];
  const open = new Set(editors.tabs.get().map(({ uri }) => uri));
  const last = editors.recent.get().find((uri) => open.has(uri) && isWritable(uri));
  return last ? [last] : [];
}
/** 쓰고 있는 문서가 맨 앞 */
const openDocuments = (accessor: ServicesAccessor, is: (uri: Uri) => boolean): Uri[] =>
  [...new Set([...writingOf(accessor), ...accessor.get(IEditorService).tabs.get().flatMap(({ uri }) => uri ?? [])])].filter(is);
/** 열려 있지 않아도 놓기 전에 저장된다 */
async function append(accessor: ServicesAccessor, uri: Uri, content: string): Promise<void> {
  const reference = await accessor.get(ITextFileService).acquire(uri);
  try {
    const { model } = reference;
    // 맨 위의 줄들 가운데 마지막 뒤에
    const last = readBlocks(uri, model.text).filter((block) => (block.parentId ?? null) === null).at(-1)?.nodeId ?? '';
    model.setText(applyOperations(uri, model.text, [{ op: 'insert', after: last, content }]), { origin: 'person' });
  } finally {
    reference.dispose();
  }
}

registerSendTarget({
  id: 'cursor', group: 'document', order: 1, icon: 'file', feature: 'ai.inline',
  places: (accessor) =>
    writingOf(accessor).filter(isMarkdown).map((uri): SendPlace => ({
      key: uri, label: baseName(uri), hint: '커서에',
      send: async (services, text) => {
        const editors = services.get(IEditorService);
        const tab = editors.tabs.get().find((each) => each.uri === uri && editors.viewOf(each.tabId) !== null);
        const view = tab ? editors.viewOf(tab.tabId) : null;
        const session = view && services.get(IWritingSessions).of(view);
        if (!session) throw new AppError('invalid', '그 문서를 편집할 수 있게 열고 하세요');
        session.offer(text);
        view.focus();
        return '커서 자리에 회색으로 띄웠습니다. Tab으로 받습니다';
      },
    })),
});
registerSendTarget({
  id: 'end', group: 'document', order: 2, icon: 'file',
  places: (accessor) => openDocuments(accessor, isMarkdown).map((uri): SendPlace => ({ key: uri, label: baseName(uri), hint: '끝에', send: async (services, text) => (await append(services, uri, text), `「${nameOf(uri)}」 끝에 더했습니다`) })),
});
registerSendTarget({
  id: 'outline', group: 'document', order: 3, icon: 'outline',
  places: (accessor) => openDocuments(accessor, isOutline).map((uri): SendPlace => ({ key: uri, label: baseName(uri), hint: '불릿', send: async (services, text) => (await append(services, uri, toBullets(text)), `「${nameOf(uri)}」에 불릿으로 더했습니다`) })),
});
registerSendTarget({
  id: 'scaffold', group: 'other', order: 1, icon: 'outline', feature: 'scaffold',
  places: (accessor) => writingOf(accessor).filter(isMarkdown).map((uri): SendPlace => ({ key: uri, label: '목차에 새 절로', hint: nameOf(uri), send: async (services, text) => (await append(services, uri, toSection(text)), '새 절로 더했습니다') })),
});
registerSendTarget({
  id: 'memo', group: 'other', order: 2, icon: 'memo', feature: 'notes',
  places: (accessor) => writingOf(accessor).map((uri): SendPlace => ({ key: uri, label: '메모로 저장', hint: nameOf(uri), send: async (services, text) => (await services.get(ISectionNotesService).addText(uri, text), '이 문서의 메모로 남겼습니다') })),
});
registerSendTarget({
  id: 'library', group: 'other', order: 3, icon: 'library', feature: 'library',
  places: (accessor) =>
    writingOf(accessor).map((uri): SendPlace => ({
      key: uri, label: '서재에 저장', hint: nameOf(uri),
      send: async (services, text) => {
        await services.get(ILibraryService).add(uri, { kind: 'excerpt', title: text.split('\n')[0]!.replace(/^\s*(?:#{1,6}|[-*•])\s+/, '').slice(0, 40) || 'AI의 답', excerpt: text, origin: 'agent' });
        return '서재에 저장했습니다';
      },
    })),
});
