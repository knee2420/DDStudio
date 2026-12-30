import './chat.css';
import { BLOCKS_DRAG_TYPE } from 'editor-blocknote/light';
import { mapObservable } from '../../../../base/common/observable';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { keybindingRegistry } from '../../../../platform/keybinding/common/keybinding';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { registerOverlay } from '../../../../workbench/browser/overlays';
import { registerView } from '../../../../workbench/common/views';
import { registerClaimAction } from '../../../../workbench/contrib/evidence/common/claimActions';
import { FILES_DRAG_TYPE } from '../../../../workbench/contrib/files/common/explorer';
import { registerExplorerAction } from '../../../../workbench/contrib/files/common/explorerExtensions';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { baseName } from '../../../../base/common/path';
import { registerComposerDrop } from '../../../browser/composerDrops';
import { AgentRunningKey } from '../../../common/contextkeys';
import { IAskService } from '../../../services/asks/common/asks';
import { IChatService, IComposerContext } from '../common/chatService';
import { OpenConversation } from '../../../services/conversations/common/conversations';
import { AddContext, AddMessageToAgent, CancelTask, CHAT_VIEW, NewChat, RecheckClaim, ResumeTask, SendToAgent, ShowChat } from '../common/chat';
import './chatService';
import './sessionTabsService';
import './composerContext';
import { ChatButton, ChatView } from './chatView';
import { AttachedPlaces } from './attachedPlaces';
import { SessionMarks } from './sessionMarks';
import { SessionConfirm } from './sessionTabsBar';
import { CompleteSessionsHere, ISessionTabs, PreviousTab } from '../common/sessionTabs';
import { contextOfActive, contextOfBlocks, contextOfDrag, contextOfFiles } from './contextItems';

const workspaceOpen = 'workspaceOpen';
const show = (accessor: ServicesAccessor) => accessor.get(ILayoutService).showView(CHAT_VIEW);
const focusInput = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('.app-chat textarea.agent-input')?.focus());

registerView({ id: CHAT_VIEW, title: 'AI 채팅', icon: 'chat', location: 'right', order: 0, component: ChatView, count: (accessor) => mapObservable(accessor.get(IAskService).pending, (asks) => asks.length) });
registerOverlay({ id: 'chatButton', component: ChatButton });
registerOverlay({ id: 'sessionConfirm', component: SessionConfirm });
registerDocumentLayer({ id: 'sessionMarks', place: 'over', order: 3, component: SessionMarks });
registerDocumentLayer({ id: 'attachedPlaces', place: 'over', order: 2, component: AttachedPlaces });
registerComposerDrop({ type: FILES_DRAG_TYPE, read: (_, data) => contextOfDrag(data) });
registerComposerDrop({ type: BLOCKS_DRAG_TYPE, read: (accessor, data) => contextOfBlocks(data, accessor.get(IEditorService)) });
registerExplorerAction({ id: AddContext.id, label: '대화에 붙이기', input: (items) => ({ items: contextOfFiles(items) }) });
registerClaimAction({ id: RecheckClaim.id, label: '이 판정만 다시 보기', input: (claim) => ({ claimId: claim.claimId, text: claim.text, uri: claim.target.uri }) });

registerAction(ShowChat, { title: 'AI 채팅', icon: 'chat', when: workspaceOpen, menus: [{ id: MenuId.AppView, group: '2_views', order: 9 }] }, (accessor) => {
  show(accessor);
  focusInput();
});
registerAction(NewChat, { title: '새 대화', feature: 'ai.composer', icon: 'chat-new', when: workspaceOpen }, (accessor) => {
  accessor.get(IChatService).list.get()?.create();
  show(accessor);
  focusInput();
});
registerAction(PreviousTab, { title: '대화의 직전 탭', when: workspaceOpen, keybinding: 'Alt+[' }, (accessor) => accessor.get(ISessionTabs).back());
registerAction(CompleteSessionsHere, { title: '이 문서의 AI 표시 모두 완료', when: 'tabOpen', menus: [{ id: MenuId.DocumentMore, group: '2_agent', order: 3 }] }, async (accessor, input) => {
  const uri = input?.uri ?? accessor.get(IEditorService).active.get()?.uri;
  if (uri) await accessor.get(ISessionTabs).completeHere(uri);
});
registerAction(OpenConversation, { title: '대화 열기', palette: false }, (accessor, { conversationId }) => {
  const list = accessor.get(IChatService).list.get();
  if (conversationId === null) list?.create();
  else list?.open(conversationId);
  show(accessor);
});
registerAction(AddContext, { title: '대화에 붙이기', feature: 'ai.composer', icon: 'chat', when: 'tabOpen', keybinding: 'Ctrl+Shift+L', menus: [{ id: MenuId.DocumentMore, group: '2_agent', order: 1 }, { id: MenuId.DocumentSelection, order: 5 }, { id: MenuId.DocumentBlocks, order: 1 }] }, (accessor, input) => {
  const context = accessor.get(IComposerContext);
  for (const item of input?.items ?? contextOfActive(accessor.get(IEditorService))) context.add(item);
  if (!input) context.dropPicked();
  show(accessor);
  focusInput();
});
keybindingRegistry.register({ command: AddContext.id, keys: 'Ctrl+L', when: 'editorFocus' });
registerAction(SendToAgent, { title: '에이전트에게 시키기', feature: 'ai.composer', palette: false }, (accessor, { prompt, ...extra }) => {
  const chat = accessor.get(IChatService);
  const before = chat.current.get()?.running;
  show(accessor);
  chat.send(prompt, extra);
  return { taskId: before ? null : (chat.current.get()?.taskId ?? null) };
});
registerAction(AddMessageToAgent, { title: '하던 일에 말 더하기', feature: 'ai.composer', palette: false }, (accessor, { text }) => accessor.get(IChatService).addMessage(text));
registerAction(CancelTask, { title: '에이전트 멈추기', when: AgentRunningKey.name, keybinding: 'Ctrl+.' }, (accessor) => accessor.get(IChatService).cancel());
registerAction(ResumeTask, { title: '이어 하기', feature: 'ai.composer', palette: false }, (accessor, { taskId, limits }) => accessor.get(IChatService).resume(taskId, limits));
registerAction(RecheckClaim, { title: '이 판정만 다시 보기', feature: 'ai.composer', palette: false }, (accessor, { claimId, text, uri }) => {
  show(accessor);
  accessor.get(IChatService).send(`이 주장의 판정만 다시 봐 줘: 「${text}」`, { claimId, context: uri === null ? [] : [{ id: claimId, kind: 'document', role: 'verify', target: { uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) }, preview: baseName(uri), use: null, stats: null, blocks: null, find: null }] });
});
