import type { SourceId, Uri } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import { useEffect, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { BlockedError, IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { PlanLock } from '../../../../workbench/browser/menuItems';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { ShowChat } from '../../chat/common/chat';
import { IChatService, IComposerContext } from '../../chat/common/chatService';
import { SummarizeSource } from '../common/reader';
import { captureRegion } from './captureRegion';

const elementOf = (view: IDocumentView): Element => view.element as Element;

/** 원문 머리 아래. 요약, 질문, 영역 고르기 */
export function ReaderBar({ uri, sourceId, view }: { uri: Uri | null; sourceId: SourceId | null; view: IDocumentView | null }) {
  const entitlements = useService(IEntitlementService);
  const commands = useService(ICommandService);
  const context = useService(IComposerContext);
  const chat = useService(IChatService);
  const sources = useService(ISourcesService);
  const notifications = useService(INotificationService);
  useObservable(entitlements.state);
  const [isPicking, setIsPicking] = useState(false);
  const isLocked = !entitlements.has('reader');
  const allowed = (run: () => void) => () => {
    try {
      entitlements.require('reader');
      run();
    } catch (error) {
      if (!(error instanceof BlockedError)) throw error;
    }
  };
  /** 고른 글이 있으면 그 글을, 없으면 자료를 붙인다 */
  const attach = (): boolean => {
    const picked = view?.selection();
    const target = { uri, sourceId, snapshotId: null, label: uri ? baseName(uri) : '자료' };
    context.add(picked?.text.trim() ? { kind: 'selection', role: 'material', target: { ...target, anchor: picked.anchor }, preview: picked.text } : { kind: 'source', role: 'material', target: { ...target, anchor: null } });
    commands.run(ShowChat);
    return Boolean(picked?.text.trim());
  };
  const explain = () => {
    if (!view?.selection()?.text.trim()) return notifications.error(new Error('원문에서 글을 끌어 고르세요'), '설명할 글을 먼저 고르세요');
    attach();
    chat.send('붙인 글이 무슨 뜻인지, 이 자료에서 어떤 자리에 있는 말인지 쉽게 설명해 줘.');
  };
  const capture = async (box: DOMRect) => {
    setIsPicking(false);
    try {
      const image = await captureRegion(elementOf(view!), box);
      const [added] = await sources.add([new File([image], `${uri ? baseName(uri) : '자료'}의 일부.png`, { type: 'image/png' })]);
      if (added) context.add({ kind: 'source', target: { uri: null, sourceId: added.sourceId, snapshotId: null, anchor: null, label: added.title } });
      commands.run(ShowChat);
    } catch (error) {
      notifications.error(error, '영역을 붙이지 못했습니다');
    }
  };
  return (
    <Toolbar variant="bar" aria-label="자료 읽기">
      <Toolbar.Item render={<Button size="xs" variant="ghost" onClick={() => commands.run(SummarizeSource)} />}><Icon name="sparkles" size={12} /> 요약{isLocked && <PlanLock />}</Toolbar.Item>
      <Toolbar.Item render={<Button size="xs" variant="ghost" title="고른 글이나 이 자료를 대화에 붙이기" onClick={allowed(attach)} />}><Icon name="chat" size={12} /> 이 자료로 질문{isLocked && <PlanLock />}</Toolbar.Item>
      <Toolbar.Item render={<Button size="xs" variant="ghost" title="고른 글이 무슨 뜻인지 묻기" onClick={allowed(explain)} />}><Icon name="help" size={12} /> 고른 글 설명{isLocked && <PlanLock />}</Toolbar.Item>
      <Toolbar.Item render={<Button size="xs" variant="ghost" aria-pressed={isPicking} title="끌어서 고른 네모를 그림으로 대화에 붙이기" disabled={!view} onClick={allowed(() => setIsPicking(!isPicking))} />}><Icon name="crop" size={12} /> 영역 고르기{isLocked && <PlanLock />}</Toolbar.Item>
      {isPicking && view && createPortal(<RegionPicker onPick={(box) => void capture(box)} onCancel={() => setIsPicking(false)} />, elementOf(view))}
    </Toolbar>
  );
}

const MIN = 8;
/** 원문을 덮고 네모를 끌게 한다. Esc로 그만둔다 */
function RegionPicker({ onPick, onCancel }: { onPick: (box: DOMRect) => void; onCancel: () => void }) {
  const [drag, setDrag] = useState<{ x: number; y: number; toX: number; toY: number } | null>(null);
  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === 'Escape' && onCancel();
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [onCancel]);
  const box = drag && new DOMRect(Math.min(drag.x, drag.toX), Math.min(drag.y, drag.toY), Math.abs(drag.toX - drag.x), Math.abs(drag.toY - drag.y));
  const move = ({ clientX, clientY }: PointerEvent) => drag && setDrag({ ...drag, toX: clientX, toY: clientY });
  return (
    <div className="app-region-picker" aria-label="원문의 영역 고르기"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDrag({ x: event.clientX, y: event.clientY, toX: event.clientX, toY: event.clientY }); }}
      onPointerMove={move}
      onPointerUp={() => { setDrag(null); if (box && box.width > MIN && box.height > MIN) onPick(box); }}
    >
      {box ? <i style={{ position: 'fixed', left: box.left, top: box.top, width: box.width, height: box.height }} /> : <p>끌어서 고르세요 · Esc로 그만두기</p>}
    </div>
  );
}
