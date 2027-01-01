import type { SnapshotInput } from 'contracts';
import { readBlocks } from '../../../../../editor/common/documentText';
import type { IEditorService } from '../../../../services/editor/common/editorService';
import type { ITextFileModel } from '../../../../services/textfile/common/textfiles';

/** 열린 문서의 지금 모습. 저장하지 않은 글과 화면에 보이는 너비까지 담는다 */
export function toLiveSnapshot({ uri, text, version }: ITextFileModel, editors: IEditorService): SnapshotInput {
  const tab = editors.tabs.get().find((each) => each.uri === uri);
  const element = (tab && editors.viewOf(tab.tabId)?.element) as { clientWidth?: number } | null | undefined;
  return { uri, content: text, version, nodeIds: readBlocks(uri, text).map(({ nodeId }) => nodeId), width: element?.clientWidth ?? 0 };
}
