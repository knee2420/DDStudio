import './inlineWriting.css';
import './writingGuides';
import './writingSession';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { registerSettingRow } from '../../../../workbench/common/settingPages';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { AutoSuggestSetting, EditSelection, SuggestText } from '../common/inlineWriting';
import { EditLayer } from './editLayer';
import { SuggestionLayer } from './suggestionLayer';
import { IWritingSessions } from '../common/writingSessions';
import type { WritingSession, WritingSessions } from './writingSession';

registerSettingRow(AutoSuggestSetting, { page: 'documents', order: 8, detail: '글을 쓰다 멈추면 이어 쓸 글을 회색으로 보입니다. Tab으로 받고 Esc로 버립니다. 멈출 때마다 모델을 부릅니다' });
registerDocumentLayer({ id: 'inlineSuggestion', place: 'over', order: 6, component: SuggestionLayer });
registerDocumentLayer({ id: 'inlineEdit', place: 'over', order: 7, component: EditLayer });

const sessionOf = (accessor: ServicesAccessor): WritingSession => {
  const view = accessor.get(IEditorService).activeView.get();
  const session = view && (accessor.get(IWritingSessions) as WritingSessions).of(view);
  if (!session) throw new AppError('invalid', 'Markdown 문서에서만 할 수 있습니다');
  return session;
};
registerAction(SuggestText, { title: '이어 쓰기 제안', feature: 'ai.inline', icon: 'sparkles', when: 'tabOpen', keybinding: 'Alt+Shift+\\', menus: [{ id: MenuId.DocumentMore, group: '2_agent', order: 2 }] }, (accessor) => sessionOf(accessor).suggest());
registerAction(EditSelection, { title: 'AI 편집', feature: 'ai.inline', icon: 'sparkles', when: 'tabOpen', keybinding: 'Ctrl+Shift+E', menus: [{ id: MenuId.DocumentSelection, order: 1 }] }, (accessor) => {
  if (!sessionOf(accessor).edit.open()) throw new AppError('invalid', '고칠 글을 먼저 고르세요');
});
