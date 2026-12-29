import { Button } from 'design-kit/core/inputs/button';
import { Spinner } from 'design-kit/core/display/spinner';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { Icon } from '../../../../workbench/browser/icons';
import { REFINE_GROUPS } from '../common/prompts';
import { Failure } from './failure';
import { Placed, useWritingSession } from './placed';
import { InstructionForm } from './instructionForm';
import type { WritingSession } from './writingSession';

export function SuggestionLayer({ view }: DocumentLayerProps) {
  const session = useWritingSession(view);
  return session && <SuggestionBar key={view.uri} view={view} session={session} />;
}

/** 회색 글 아래의 막대. 글은 편집기가 그린다 */
function SuggestionBar({ view, session }: { view: DocumentLayerProps['view']; session: WritingSession }) {
  const state = useObservable(session.completion);
  const [isRefining, setIsRefining] = useState(false);
  const entitlements = useService(IEntitlementService);
  // 받아 둔 제안은 등급이 내려가도 넣을 수 있지만, 새로 부탁하지는 못한다
  const ifAllowed = (run: () => void) => (entitlements.has('ai.inline') ? run() : entitlements.explain('ai.inline'));
  const [liked, setLiked] = useState(false);
  const text = state.status === 'shown' ? state.text : null;
  useEffect(() => {
    if (state.status === 'shown') return;
    setLiked(false);
    if (state.status !== 'asking') setIsRefining(false);
  }, [state.status]);

  if (state.status !== 'shown' && state.status !== 'asking' && state.status !== 'failed') return null;
  const boxOf = () => {
    const ghost = view.element.querySelector('.dd-inline-suggestion')?.getClientRects();
    const last = ghost?.[ghost.length - 1];
    return last ? { left: ghost![0]!.left, top: ghost![0]!.top, right: last.right, bottom: last.bottom } : session.writing.caretBox();
  };
  return (
    <Placed view={view} boxOf={boxOf} at={state} className="app-suggestion" role="group" aria-label="이어 쓰기 제안">
      {state.status === 'asking' && <span className="app-suggestion-bar" role="status"><Spinner size="sm" label="이어 쓸 글을 짓는 중" /> 이어 쓸 글을 짓는 중 <Button size="xs" variant="ghost" onClick={() => session.dismiss()}>멈춤</Button></span>}
      {state.status === 'failed' && (
        <span className="app-suggestion-bar" role="alert">
          <Failure error={state.error} />
          <Button size="xs" variant="outline" onClick={() => ifAllowed(() => void session.suggest())}>다시</Button>
          <Button size="xs" variant="ghost" onClick={() => session.dismiss()}>닫기</Button>
        </span>
      )}
      {text !== null && (
        <span className="app-suggestion-bar" onMouseDown={(event) => event.preventDefault()}>
          <small>AI 제안</small>
          <Button size="xs" variant="primary" title="Tab 또는 →" onClick={() => session.accept()}>수락 <Icon name="arrow-right" size={12} /></Button>
          <Button size="xs" variant="ghost" aria-expanded={isRefining} onClick={() => ifAllowed(() => setIsRefining(!isRefining))}>제안 다듬기</Button>
          <Button size="xs" variant="ghost" aria-label="좋아요" title="좋아요" aria-pressed={liked} onClick={() => setLiked(!liked)}><Icon name="thumbs-up" size={12} /></Button>
          <Button size="xs" variant="ghost" aria-label="싫어요" title="이 제안 숨기기 (Esc)" onClick={() => session.dismiss()}><Icon name="thumbs-down" size={12} /></Button>
        </span>
      )}
      {isRefining && text !== null && <InstructionForm label="제안을 어떻게 다듬을까요?" groups={REFINE_GROUPS} onRun={(instruction) => void session.suggest(instruction)} onClose={() => { setIsRefining(false); view.focus(); }} />}
    </Placed>
  );
}
