import type { Anchor, Piece } from 'contracts';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Tabs } from 'design-kit/core/layout/tabs';
import { useEffect, useMemo, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { formatRegistry } from '../../../../editor/common/editorRegistry';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { PlanNotice } from '../../../../workbench/browser/planNotice';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { IEditorService, OpenDocument, type DocumentTab } from '../../../../workbench/services/editor/common/editorService';
import { SendButton, SendMenu, type SendRequest } from '../../../browser/sendMenu';
import { ShowChat } from '../../chat/common/chat';
import { IComposerContext } from '../../chat/common/chatService';
import { findFigures, pageOf } from '../common/reader';
import { IReaderService } from './readerService';

const isSource = (tab: DocumentTab): boolean => tab.uri === null || formatRegistry.forUri(tab.uri) !== undefined;

/** 보고 있는 자료의 요약. 줄마다 원문의 자리가 있다 */
export function ReaderView() {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const active = useObservable(useService(IEditorService).active);
  if (!entitlements.has('reader')) return <PlanNotice feature="reader" detail="자료를 줄마다 근거가 달린 요약으로 읽고, 그 자리로 바로 갑니다." />;
  if (!active || !isSource(active)) return <p className="app-empty">PDF나 자료를 열면 여기에 요약이 나옵니다</p>;
  return <Reader key={active.uri ?? active.sourceId} tab={active} />;
}

function Reader({ tab: { uri, sourceId: outsideId } }: { tab: DocumentTab }) {
  const sources = useService(ISourcesService);
  const reader = useService(IReaderService);
  const commands = useService(ICommandService);
  const context = useService(IComposerContext);
  const notifications = useService(INotificationService);
  const state = useObservable(useMemo(() => sources.stateOf({ uri, sourceId: outsideId }), [sources, uri, outsideId]));
  const sourceId = state?.source?.sourceId ?? outsideId;
  const title = state?.source?.title ?? (uri ? baseName(uri) : '자료');
  const summary = useObservable(reader.summaries).find((each) => each.sourceId === sourceId);
  const isRunning = useObservable(reader.running).has(sourceId ?? '');
  const [tab, setTab] = useState<'summary' | 'figures'>('summary');
  const [sending, setSending] = useState<SendRequest | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  if (!sourceId) return <div className="app-empty"><Spinner label="자료 읽는 중" /></div>;

  const go = (key: string, anchor: Anchor) => {
    setShown(key);
    commands.run(OpenDocument, { target: { uri, sourceId: uri === null ? sourceId : null, anchor } });
  };
  const ask = (text: string, anchor: Anchor) => {
    context.add({ kind: 'selection', role: 'material', target: { uri, sourceId, snapshotId: null, anchor, label: title }, preview: text });
    commands.run(ShowChat);
  };
  const start = () => void reader.summarize(sourceId, title).catch((error: unknown) => notifications.error(error, '요약하지 못했습니다'));
  const line = (key: string, text: string, anchor: Anchor, quote: string) => (
    <li key={key} aria-current={shown === key || undefined}>
      <Pressable title={`원문에서 보기: ${quote}`} onClick={() => go(key, anchor)}>{text}{pageOf(anchor) && <small> {pageOf(anchor)}쪽</small>}</Pressable>
      <span>
        <IconButton label="이 부분으로 질문하기" onClick={() => ask(quote, anchor)}><Icon name="chat" size={12} /></IconButton>
        <SendButton kind="item" read={() => `${text} (${title}${pageOf(anchor) ? `, ${pageOf(anchor)}쪽` : ''})`} onOpen={setSending} />
      </span>
    </li>
  );
  return (
    <div className="app-reader">
      <header>
        <Tabs value={tab} onValueChange={(next: typeof tab) => setTab(next)}>
          <Tabs.List variant="plain" size="sm" aria-label="자료 읽기">
            <Tabs.Tab value="summary">요약</Tabs.Tab>
            <Tabs.Tab value="figures">그림과 표</Tabs.Tab>
          </Tabs.List>
        </Tabs>
        {tab === 'summary' && summary && !isRunning && <Button size="xs" variant="ghost" onClick={start}>다시 요약</Button>}
      </header>
      {tab === 'figures' ? (
        <Figures sourceId={sourceId} line={(label, piece) => line(piece.pieceId, piece.text === label ? label : piece.text, piece.anchor, piece.text)} />
      ) : isRunning ? (
        <div className="app-empty"><Spinner label="요약하는 중" /><Button size="xs" variant="ghost" onClick={() => reader.stop(sourceId)}>그만두기</Button></div>
      ) : !summary ? (
        <div className="app-empty"><p>「{title}」을 줄마다 근거를 달아 요약합니다</p><Button size="sm" variant="primary" onClick={start}><Icon name="sparkles" size={13} /> 요약하기</Button></div>
      ) : (
        <>
          {summary.coverage < 1 && <p className="app-reader-note">길어서 앞의 {Math.max(1, Math.round(summary.coverage * 100))}%만 읽었습니다</p>}
          {summary.sections.map(({ title: name, lines }, at) => <section key={at} aria-label={name}><h4>{name}</h4><ul>{lines.map(({ text, anchor, quote }, index) => line(`${at}/${index}`, text, anchor, quote))}</ul></section>)}
        </>
      )}
      <SendMenu request={sending} onClose={() => setSending(null)} />
    </div>
  );
}

function Figures({ sourceId, line }: { sourceId: string; line: (label: string, piece: Piece) => React.ReactNode }) {
  const sources = useService(ISourcesService);
  const [figures, setFigures] = useState<ReturnType<typeof findFigures> | null>(null);
  useEffect(() => {
    let left = false;
    sources.pieces(sourceId, null).then((pieces) => !left && setFigures(findFigures(pieces)), () => !left && setFigures([]));
    return () => {
      left = true;
    };
  }, [sources, sourceId]);
  if (!figures) return <div className="app-empty"><Spinner label="찾는 중" /></div>;
  if (figures.length === 0) return <p className="app-empty">「그림 1」, 「표 1」 같은 제목을 찾지 못했습니다</p>;
  return <ul>{figures.map(({ label, piece }) => line(label, piece))}</ul>;
}
