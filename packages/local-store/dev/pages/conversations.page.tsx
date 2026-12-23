import { Button } from 'design-kit/core/inputs/button';
import { createListProvider, type TreeStore } from 'navigator';
import { Palette, SearchView, TreeView } from 'navigator/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Message } from '../../src/index';
import { createConversationProviders, messageRef, parseRef, textOf } from '../conversationProviders';
import type { StorePageMeta } from '../page';
import { sandbox } from '../sandboxClient';

interface Saved {
  expanded: string[];
  recent: string[];
}

async function readSaved(): Promise<Saved> {
  const snapshot = await sandbox.workspace();
  const layout = JSON.parse(snapshot?.layoutJson ?? '{}') as { expanded?: string[] };
  return { expanded: layout.expanded ?? [], recent: snapshot?.recentDocuments ?? [] };
}

function Conversations({ log }: { log: (msg: string) => void }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [run, setRun] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    readSaved().then(setSaved, (e: Error) => setError(e.message));
  }, [run]);

  const restart = async () => {
    await sandbox.restart();
    setSaved(null);
    setRun((n) => n + 1);
    log('DB를 닫았다 다시 열었습니다');
  };
  if (error) return <p role="alert">{error}</p>;
  return saved ? <Browser key={run} saved={saved} restart={restart} log={log} /> : <p>여는 중</p>;
}

function Browser({ saved, restart, log }: { saved: Saved; restart: () => Promise<void>; log: (msg: string) => void }) {
  const tree = useRef<TreeStore>(null);
  const [recent, setRecent] = useState(saved.recent);
  const [selected, setSelected] = useState<{ id: string; messages: Message[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [palette, setPalette] = useState<string | null>(null);

  const open = useCallback(
    async (id: string) => {
      const { sessionId } = parseRef(id);
      setSelected({ id, messages: await sandbox.messages(sessionId) });
      setRecent((prev) => {
        const next = [sessionId, ...prev.filter((other) => other !== sessionId)].slice(0, 5);
        void sandbox.saveWorkspace({ recentDocuments: next });
        return next;
      });
    },
    [],
  );
  const providers = useMemo(() => createConversationProviders((id) => void open(id).then(() => tree.current?.reveal(id))), [open]);

  const addSamples = async () => {
    await sandbox.addSampleSet();
    providers.changed();
  };
  const remove = async (id: string) => {
    await sandbox.deleteSession(id);
    providers.changed();
    if (selected && parseRef(selected.id).sessionId === id) setSelected(null);
    log(`대화 삭제: ${id.slice(0, 8)}`);
  };
  const commands = createListProvider({
    prefix: '>',
    items: () => [
      { id: 'samples', label: '샘플 대화 넣기', run: addSamples },
      { id: 'backup', label: '지금 백업하기', run: async () => log(`백업: ${(await sandbox.backup()).file}`) },
      { id: 'restart', label: '앱 다시 켜기', run: restart },
    ],
    run: (item) => item.run(),
  });
  const { index } = parseRef(selected?.id ?? '');

  return (
    <>
      <div className="ls-row">
        <Button size="sm" variant="primary" onClick={() => void addSamples()}>샘플 대화 넣기</Button>
        <Button size="sm" variant="outline" onClick={() => setSearching(!searching)}>{searching ? '대화 목록' : '메시지 검색'}</Button>
        <Button size="sm" variant="outline" onClick={() => setPalette('')}>대화 찾기</Button>
        <Button size="sm" variant="outline" onClick={() => setPalette('>')}>명령</Button>
        <Button size="sm" variant="outline" onClick={() => void restart()}>앱 다시 켜기</Button>
      </div>
      <Palette
        open={palette !== null}
        initialQuery={palette ?? ''}
        onOpenChange={(next) => !next && setPalette(null)}
        providers={[providers.palette, commands]}
        recentIds={recent}
        onRunError={(e) => log(`실패: ${(e as Error).message}`)}
      />
      <div className="ls-conversations">
        <div className="ls-conversation-list">
          {searching ? (
            <SearchView provider={providers.search} onOpen={(group, match) => void open(messageRef(group.id, match.line - 1))} />
          ) : (
            <TreeView
              ref={tree}
              provider={providers.tree}
              label="대화 목록"
              initialExpanded={saved.expanded}
              onExpandedChange={(expanded) => void sandbox.saveWorkspace({ layoutJson: JSON.stringify({ expanded }) })}
              onOpen={(item) => void open(item.id)}
              empty="저장된 대화가 없습니다"
              menu={(items) => {
                const [first] = items;
                if (!first?.isFolder || items.length > 1) return [];
                return [
                  { id: 'rename', label: '제목 바꾸기', shortcut: 'F2', onSelect: () => tree.current?.startRename(first.id) },
                  { id: 'delete', label: '대화 지우기', danger: true, onSelect: () => void remove(first.id) },
                ];
              }}
            />
          )}
        </div>
        <section className="ls-pre" aria-label="대화 내용">
          {!selected && '대화를 고르세요'}
          {selected?.messages.length === 0 && '아직 메시지가 없습니다'}
          {selected?.messages.map((message, i) => (
            <p key={message.id} aria-current={i === index || undefined}>
              <strong>{message.role}</strong> {textOf(message)}
            </p>
          ))}
        </section>
      </div>
    </>
  );
}

const page: StorePageMeta = {
  group: 'scenario',
  order: 3,
  title: 'Conversations',
  badge: 'live',
  exportPath: 'store.conversations · store.workspaces',
  description:
    '저장된 대화를 목록·검색·팔레트로 찾아봅니다. 펼침과 최근 대화는 workspace_snapshots에 저장되어, DB를 닫았다 다시 열어도 돌아옵니다. F2로 제목을 바꿉니다.',
  spec: [
    { name: 'workspaces.get', type: '(workspaceId) => Promise<WorkspaceSnapshot | null>', description: '앱을 켤 때 배치와 최근 문서를 읽는다' },
    { name: 'workspaces.saveLayout', type: '(workspaceId, layoutJson) => Promise<void>', description: '최근 문서는 건드리지 않는다' },
    { name: 'workspaces.saveRecentDocuments', type: '(workspaceId, ids) => Promise<void>', description: '배치는 건드리지 않는다' },
    { name: 'conversations.renameSession', type: '(id, title) => Promise<boolean>', description: '없는 대화면 false. 목록 순서는 그대로다' },
  ],
  render: (log) => <Conversations log={log} />,
};

export default page;
