import { AgentThread, AgentUiProvider, ConversationListPanel, type MentionTarget } from 'agent-ui/react';
import type { ConversationList, ToolRecord } from 'agent-ui';
import type { Permission, Scope } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import { onUnexpectedError } from '../../../../base/common/event';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { FILES_DRAG_TYPE } from '../../../../workbench/contrib/files/common/explorer';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { IFileService } from '../../../../workbench/services/files/common/fileService';
import { IDocumentIndex } from '../../../../workbench/services/files/common/documentIndex';
import { ActivityRow, RowButton } from '../../../browser/activityRow';
import { getChatTrays, getToolView } from '../../../browser/chatExtensions';
import { IChatService, IComposerContext, SentExtra } from '../common/chatService';
import { ITaskViewService } from '../../../services/tasks/common/tasks';
import { CHAT_VIEW, NewChat, ResumeTask, ShowChat } from '../common/chat';
import { ComposerChips, SentChips } from './contextChips';
import { contextOfDrag, contextOfFile } from './contextSources';

/** 오른쪽 칸의 대화. 칸을 닫아도 일은 이어진다 */
export function ChatView() {
  const list = useObservable(useService(IChatService).list);
  if (!list) return <p className="app-empty">작업 폴더를 열면 대화할 수 있습니다</p>;
  return <Chat list={list} />;
}

function Chat({ list }: { list: ConversationList }) {
  const chat = useService(IChatService);
  const commands = useService(ICommandService);
  const context = useService(IComposerContext);
  const sources = useService(ISourcesService);
  const notifications = useService(INotificationService);
  const mentions = useMentions();
  const current = useObservable(chat.current);
  const [showHistory, setShowHistory] = useState(false);
  // 대화를 고르면 목록을 접는다
  useEffect(() => setShowHistory(false), [current?.conversationId]);

  const addFiles = useCallback(
    (files: readonly File[]) =>
      void sources.add(files).then(
        (added) => added.forEach((source) => context.add({ kind: 'source', target: { uri: null, sourceId: source.sourceId, snapshotId: null, anchor: null, label: source.title } })),
        (error: unknown) => notifications.error(error, '파일을 붙이지 못했습니다'),
      ),
    [sources, context, notifications],
  );
  const drop = (event: DragEvent) => {
    const files = event.dataTransfer.getData(FILES_DRAG_TYPE);
    if (files === '') return;
    event.preventDefault();
    contextOfDrag(files).forEach((item) => context.add(item));
  };
  const renderExtra = useCallback((extra: unknown) => <SentChips items={SentExtra.safeParse(extra).data?.context ?? []} />, []);
  const renderTool = useCallback((tool: ToolRecord) => <ToolLine tool={tool} />, []);
  const takeExtra = useCallback(() => chat.takeExtra(), [chat]);
  return (
    <div className="app-chat" onDragOver={(event) => event.dataTransfer.types.includes(FILES_DRAG_TYPE) && event.preventDefault()} onDrop={drop}>
      <AgentUiProvider conversation={list} renderTool={renderTool} renderExtra={renderExtra} takeExtra={takeExtra} renderReplyFooter={({ id, end }) => end !== 'done' && <ResumeButton messageId={id} />}>
        <header>
          <Button size="sm" variant="ghost" aria-pressed={showHistory} onClick={() => setShowHistory((shown) => !shown)}><Icon name="history" size={14} />대화 기록</Button>
          <span className="app-spacer" />
          <Button size="sm" variant="ghost" onClick={() => commands.run(NewChat)}><Icon name="chat-new" size={14} />새 대화</Button>
        </header>
        {showHistory && <div className="app-chat-history"><ConversationListPanel /></div>}
        <AgentThread
          key={current?.conversationId}
          empty={<p className="app-empty">문서와 볼트 자료를 바탕으로 질문해 보세요</p>}
          placeholder="AI에게 질문, @로 파일·폴더 언급 또는 파일 끌어다 놓기"
          mentions={mentions}
          onMention={({ id }) => context.add(contextOfFile(id.replace(/\/$/, ''), id.endsWith('/')))}
          onFiles={addFiles}
          top={<ComposerChips />}
          tools={<Choices />}
          aboveComposer={<Trays />}
        />
      </AgentUiProvider>
    </div>
  );
}

/** 본체가 보낸 줄로 그린다. 에이전트의 말로 그리지 않는다 */
function ToolLine({ tool: { callId } }: { tool: ToolRecord }) {
  const tasks = useService(ITaskViewService);
  const activity = useObservable(tasks.viewOf(tasks.taskOf(callId) ?? '')).activities.find((each) => each.callId === callId);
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

const PERMISSIONS: Readonly<Record<Permission, { label: string; detail: string }>> = {
  read_only: { label: '읽기만', detail: '문서를 고치지 않습니다' },
  ask: { label: '승인받고 고치기', detail: '고친 곳을 보고 승인하면 파일에 저장합니다' },
  allow_edits: { label: '바로 고치기', detail: '승인을 기다리지 않고 저장합니다' },
};
const WEB: Readonly<Record<Scope['web'], { label: string; detail: string }>> = {
  off: { label: '웹 안 봄', detail: '작업 폴더와 붙인 자료만 봅니다' },
  ask: { label: '웹은 묻고', detail: '밖으로 보낼 말을 보이고 허락을 받습니다' },
  on: { label: '웹도 봄', detail: '묻지 않고 찾아봅니다' },
};
function Choices() {
  const chat = useService(IChatService);
  const { permission, web } = useObservable(chat.options);
  return (
    <>
      <Choice label="고칠 권한" options={PERMISSIONS} value={permission} onChange={(value) => chat.setOptions({ permission: value })} />
      <Choice label="웹" options={WEB} value={web} onChange={(value) => chat.setOptions({ web: value })} />
    </>
  );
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

/** `@`로 부를 파일과 폴더. 폴더의 번호는 `/`로 끝난다 */
function useMentions(): readonly MentionTarget[] {
  const index = useService(IDocumentIndex);
  const files = useService(IFileService);
  const [uris, setUris] = useState<readonly string[]>([]);
  useEffect(() => {
    let left = false;
    const load = () => void index.all().then((all) => !left && setUris(all), onUnexpectedError);
    load();
    const subscription = files.onDidChange(load);
    return () => {
      left = true;
      subscription.dispose();
    };
  }, [index, files]);
  return useMemo(() => {
    const folders = new Set(uris.flatMap((uri) => uri.split('/').slice(0, -1).map((_, at, parts) => parts.slice(0, at + 1).join('/'))));
    const describe = (uri: string) => uri.split('/').slice(0, -1).join('/');
    return [...uris.map((uri) => ({ id: uri, label: baseName(uri), description: describe(uri) })), ...[...folders].map((uri) => ({ id: `${uri}/`, label: `${baseName(uri)}/`, description: describe(uri) }))];
  }, [uris]);
}

/** 대화가 보이지 않을 때 오른쪽 아래의 단추 */
export function ChatButton() {
  const { rightOpen } = useObservable(useService(ILayoutService).panels);
  const chat = useService(IChatService);
  const commands = useService(ICommandService);
  const running = useObservable(chat.current)?.running;
  const isReady = useObservable(chat.list) !== null;
  if (rightOpen || !isReady) return null;
  return <Button className="app-chat-button" variant="primary" data-view={CHAT_VIEW} onClick={() => commands.run(ShowChat)}><Icon name="chat" />{running ? 'AI가 일하는 중' : 'AI 채팅'}</Button>;
}
