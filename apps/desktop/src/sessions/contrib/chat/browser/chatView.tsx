import { AgentThread, AgentUiProvider, ConversationMenu, useQuote, type ReplyBlock } from 'agent-ui/react';
import type { ChatMessage, ConversationList, ToolRecord } from 'agent-ui';
import type { Permission } from 'contracts';
import { KEEP_SELECTION } from 'editor-blocknote/light';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Menu } from 'design-kit/core/overlays/menu';
import { useCallback, useMemo, useState, useSyncExternalStore, type ComponentProps, type DragEvent } from 'react';
import { useDragOver } from '../../../../base/browser/useDragOver';
import { useObservable } from '../../../../base/browser/useObservable';
import { ApprovalPolicySetting, ExecutionPolicySetting } from '../../../../platform/agentTasks/common/agentPermissions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService, useServices } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { Icon } from '../../../../workbench/browser/icons';
import { PlanNotice } from '../../../../workbench/browser/planNotice';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { ActivityRow, RowButton } from '../../../browser/activityRow';
import { findComposerDrop } from '../../../browser/composerDrops';
import { getChatTrays, getReplyFooters, getToolView } from '../../../browser/chatExtensions';
import { IChatService, IComposerContext, SentExtra } from '../common/chatService';
import { ITaskViewService } from '../../../services/tasks/common/tasks';
import { IAgentBackendsService } from '../../../services/agentBackends/common/agentBackends';
import { conditionOf, OpenAgentSettings } from '../../agentSettings/common/agentSettings';
import { CHAT_VIEW, NewChat, ResumeTask, ShowChat } from '../common/chat';
import { useWorkspacePaths } from '../../../browser/workspacePaths';
import { ContextBar } from './contextBar';
import { ComposerChips, SentChips } from './contextChips';
import { SendButton, SendMenu, type SendRequest } from '../../../browser/sendMenu';
import { contextOfFile } from './contextItems';
import { useSessionExtraActions } from './sessionMenu';
import { SessionSide } from './sessionSide';
import { SessionTabsBar } from './sessionTabsBar';
import { ISessionTabs } from '../common/sessionTabs';

/** 오른쪽 칸의 대화. 칸을 닫아도 일은 이어진다 */
export function ChatView() {
  const list = useObservable(useService(IChatService).list);
  const { features } = useObservable(useService(IEntitlementService).state);
  if (!features.includes('ai.composer')) return <PlanNotice feature="ai.composer" detail="문서와 자료를 바탕으로 묻고, 고칠 곳을 받아 봅니다" />;
  if (!list) return <p className="app-empty">작업 폴더를 열면 대화할 수 있습니다</p>;
  return <Chat list={list} />;
}

function Chat({ list: given }: { list: ConversationList }) {
  const tabs = useService(ISessionTabs);
  const chat = useService(IChatService);
  const commands = useService(ICommandService);
  const context = useService(IComposerContext);
  const sources = useService(ISourcesService);
  const notifications = useService(INotificationService);
  const services = useServices();
  // 문서에 붙은 세션은 완료하기와 같다. 승인을 기다리는 곳이 있으면 먼저 묻는다
  const list = useMemo<ConversationList>(() => ({ ...given, archive: (id) => void tabs.complete(id).catch((error: unknown) => notifications.error(error)) }), [given, tabs, notifications]);
  const mentions = useWorkspacePaths();
  const current = useObservable(chat.current);
  const listState = useSyncExternalStore(list.subscribe, list.getState, list.getState);
  const activeSummary = listState.items.find((item) => item.id === listState.currentId) ?? null;
  const unreadCount = listState.items.filter((item) => !item.archived && item.unread).length;
  const runningCount = listState.items.filter((item) => !item.archived && item.phase !== 'idle').length;

  const [showSide, setShowSide] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [renamingHeader, setRenamingHeader] = useState(false);
  const [headerDraft, setHeaderDraft] = useState('');
  const extraActions = useSessionExtraActions();

  const addFiles = useCallback(
    (files: readonly File[]) =>
      void sources.add(files).then(
        (added) => added.forEach((source) => context.add({ kind: 'source', target: { uri: null, sourceId: source.sourceId, snapshotId: null, anchor: null, label: source.title } })),
        (error: unknown) => notifications.error(error, '파일을 붙이지 못했습니다'),
      ),
    [sources, context, notifications],
  );
  const over = useDragOver();
  const dragOver = (event: DragEvent) => {
    if (!findComposerDrop(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    over.enter();
  };
  const drop = (event: DragEvent) => {
    over.end();
    const found = findComposerDrop(event.dataTransfer);
    if (!found) return;
    event.preventDefault();
    found.read(services, event.dataTransfer.getData(found.type)).forEach((item) => context.add(item));
  };
  const renderExtra = useCallback((extra: unknown) => {
    const sent = SentExtra.safeParse(extra).data;
    return <SentChips items={sent?.context ?? []} notes={sent?.sent?.notes ?? []} />;
  }, []);
  const renderTool = useCallback((tool: ToolRecord) => <ToolLine tool={tool} />, []);
  const [sending, setSending] = useState<SendRequest | null>(null);
  const renderReplyAction = useCallback((_: unknown, text: string) => text.trim() !== '' && <SendButton kind="reply" read={() => text} onOpen={setSending} />, []);
  const renderBlockAction = useCallback(({ kind, read }: ReplyBlock) => <SendButton kind={kind} read={read} onOpen={setSending} />, []);
  const renderReplyFooter = useCallback(
    ({ id, end }: ChatMessage) => <>{end !== 'done' && <ResumeButton messageId={id} />}{getReplyFooters().map(({ id: footerId, component: Footer }) => <Footer key={footerId} messageId={id} isDone={end === 'done'} />)}</>,
    [],
  );
  const takeExtra = useCallback(() => chat.takeExtra(), [chat]);

  const startHeaderRename = () => {
    if (!activeSummary) return;
    setHeaderDraft(activeSummary.title);
    setRenamingHeader(true);
  };
  const commitHeaderRename = (commit: boolean) => {
    setRenamingHeader(false);
    if (commit && activeSummary && headerDraft.trim()) list.rename(activeSummary.id, headerDraft.trim());
  };

  return (
    <div
      className="app-chat"
      data-drop={over.isOver || undefined}
      data-side-open={showSide || undefined}
      {...{ [KEEP_SELECTION]: '' }}
      onDragOver={dragOver}
      onDragLeave={over.leave}
      onDrop={drop}
    >
      <AgentUiProvider conversation={list} renderTool={renderTool} renderExtra={renderExtra} takeExtra={takeExtra} renderReplyAction={renderReplyAction} renderBlockAction={renderBlockAction} renderReplyFooter={renderReplyFooter}>
        <header className="app-chat-header">
          <Button
            size="xs"
            variant="ghost"
            className="app-chat-side-toggle"
            aria-label="대화 기록"
            aria-pressed={showSide}
            title="세션 대시보드 열기/닫기"
            onClick={() => setShowSide((shown) => !shown)}
          >
            <Icon name="panel-left" size={14} />
            {(runningCount > 0 || unreadCount > 0) && (
              <span className="app-chat-side-badge" data-running={runningCount > 0 || undefined}>
                {runningCount > 0 ? runningCount : unreadCount}
              </span>
            )}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            aria-label="대화 검색"
            title="대화 검색"
            onClick={() => {
              setShowSide(true);
              setSearchOpen(true);
            }}
          >
            <Icon name="search" size={14} />
          </Button>
          {renamingHeader && activeSummary ? (
            <Input
              size="sm"
              autoFocus
              className="app-chat-title-input"
              aria-label="대화 이름 바꾸기"
              value={headerDraft}
              onValueChange={setHeaderDraft}
              onBlur={() => commitHeaderRename(true)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Enter') commitHeaderRename(true);
                if (event.key === 'Escape') commitHeaderRename(false);
              }}
            />
          ) : (
            <span className="app-chat-title" title={activeSummary?.title || '새 대화'} onDoubleClick={startHeaderRename}>
              {activeSummary?.title || '새 대화'}
            </span>
          )}
          <Button size="xs" variant="ghost" aria-label="새 대화" title="새 대화" onClick={() => commands.run(NewChat)}>
            <Icon name="chat-new" size={14} />
          </Button>
          {activeSummary && (
            <ConversationMenu item={activeSummary} onRenameRequest={startHeaderRename} extraActions={extraActions(activeSummary)} />
          )}
        </header>
        <div className="app-chat-body">
          <SessionSide
            open={showSide}
            searchOpen={searchOpen}
            onSearchOpenChange={setSearchOpen}
            onClose={() => setShowSide(false)}
            extraActions={extraActions}
          />
          <div className="app-chat-main">
            <SessionTabsBar />
            <AgentThread
              key={current?.conversationId}
              empty={<p className="app-empty">문서와 볼트 자료를 바탕으로 질문해 보세요</p>}
              placeholder="AI에게 질문, @로 파일·폴더 언급 또는 파일·블록 끌어다 놓기"
              mentions={mentions}
              onMention={({ id }) => context.add(contextOfFile(id.replace(/\/$/, ''), id.endsWith('/')))}
              onFiles={addFiles}
              top={<ComposerChips />}
              tools={<Choices />}
              showRunningStatus={false}
              aboveComposer={<><Trays /><ContextBar /></>}
            />
          </div>
        </div>
        <ReplySendMenu request={sending} onClose={() => setSending(null)} />
      </AgentUiProvider>
    </div>
  );
}

/** 인용은 대화의 것이라 AgentUiProvider 안에서만 꺼낼 수 있다 */
const ReplySendMenu = (props: Omit<ComponentProps<typeof SendMenu>, 'onQuote'>) => <SendMenu {...props} onQuote={useQuote()} />;

/** 본체가 보낸 줄로 그린다. 에이전트의 말로 그리지 않는다 */
function ToolLine({ tool: { callId } }: { tool: ToolRecord }) {
  const { activity } = useObservable(useService(ITaskViewService).rowOf(callId));
  if (!activity) return null;
  const View = getToolView(activity.command) ?? ActivityRow;
  return <View activity={activity} />;
}

function Trays() {
  const current = useObservable(useService(IChatService).current);
  if (!current?.taskId) return null;
  const { taskId, running } = current;
  return <div className="app-chat-trays">{getChatTrays().map(({ id, component: Tray }) => <Tray key={`${id}/${taskId}`} taskId={taskId} running={running} />)}</div>;
}

/** 마지막 답이 멈췄거나 끊겼을 때만 */
function ResumeButton({ messageId }: { messageId: string }) {
  const chat = useService(IChatService);
  const commands = useService(ICommandService);
  const current = useObservable(chat.current);
  const taskId = chat.taskOf(messageId);
  // 본체에 적히지도 못한 일은 이을 것이 없다
  const run = useObservable(useService(ITaskViewService).viewOf(taskId ?? '')).run;
  if (!taskId || !run || current?.running || current?.taskId !== taskId || !chat.isLastReply(messageId)) return null;
  return <div><RowButton onClick={() => commands.run(ResumeTask, { taskId })}>이어 하기</RowButton></div>;
}

function Choices() {
  const chat = useService(IChatService);
  const settings = useService(ISettingsService);
  const { permission } = useObservable(chat.options);
  const execution = useObservable(settings.observe(ExecutionPolicySetting));
  const approval = useObservable(settings.observe(ApprovalPolicySetting));
  const permissions: Readonly<Record<Permission, { label: string; detail: string }>> = {
    read_only: { label: '읽기만', detail: '문서를 고치지 않습니다' },
    ask: {
      label: approval === 'immediate' ? '바로 고치기(설정)' : '승인받고 고치기',
      detail: execution === 'auto'
        ? (approval === 'review' ? '묻지 않고 일합니다. 고친 글, 그림, 삭제는 승인하면 반영합니다' : '설정대로 도구를 자율 실행하고 바로 저장합니다')
        : '중요 도구와 고친 곳 모두 승인 후 파일에 반영합니다',
    },
    allow_edits: { label: '바로 고치기', detail: '도구 자율 실행 · 승인을 기다리지 않고 바로 저장합니다' },
  };
  return (
    <>
      <Choice label="고칠 권한" options={permissions} value={permission} onChange={(value) => chat.setOptions({ permission: value })} />
      <BackendButton />
    </>
  );
}
/** 무엇으로 도는지. 누르면 고르는 탭이 열린다 */
function BackendButton() {
  const backends = useService(IAgentBackendsService);
  const commands = useService(ICommandService);
  const state = useObservable(backends.state);
  const selected = useObservable(backends.selected);
  if (!state) return null;
  const model = selected?.models.find(({ id }) => id === selected.model)?.label;
  const title = state.forced !== null ? `켤 때 정한 것: ${state.forced}` : selected ? [selected.title, model, conditionOf(selected).text].filter(Boolean).join(' · ') : '에이전트를 무엇으로 돌릴지 고릅니다';
  return <Button className="app-chat-backend" size="xs" variant="ghost" title={title} aria-label={`에이전트 연결: ${title}`} onClick={() => commands.run(OpenAgentSettings)}><Icon name="bot" size={12} /><span>{state.forced ?? selected?.title ?? '연결 고르기'}</span></Button>;
}
function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: Readonly<Record<T, { label: string; detail: string }>>; value: T; onChange: (value: T) => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger render={<Button size="xs" variant="ghost" aria-label={`${label}: ${options[value].label}`} title={options[value].detail} />}>{options[value].label}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="start" side="top">
          <Menu.Popup>
            {(Object.keys(options) as T[]).map((each) => (
              <Menu.Item key={each} className="app-choice" onClick={() => onChange(each)}>
                <span>{each === value && '✓ '}{options[each].label}<small>{options[each].detail}</small></span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** 대화가 보이지 않을 때 오른쪽 아래의 단추 */
export function ChatButton() {
  const { rightOpen } = useObservable(useService(ILayoutService).panels);
  const chat = useService(IChatService);
  const commands = useService(ICommandService);
  const running = useObservable(chat.current)?.running;
  const isReady = useObservable(chat.list) !== null;
  if (rightOpen || !isReady) return null;
  return <Button className="app-chat-button" variant="primary" data-view={CHAT_VIEW} {...{ [KEEP_SELECTION]: '' }} onClick={() => commands.run(ShowChat)}><Icon name="chat" />{running ? 'AI가 일하는 중' : 'AI 채팅'}</Button>;
}
