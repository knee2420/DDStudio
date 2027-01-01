import type { Uri } from 'contracts';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Spinner } from 'design-kit/core/display/spinner';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useEffect, useMemo, useState } from 'react';
import { compareWords } from 'version-control';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { ILibraryService } from '../../../../workbench/contrib/library/common/library';
import { EDIT_GROUPS, type EditAnswer } from '../common/prompts';
import type { EditSession, EditState } from './editSession';
import { Failure } from './failure';
import { InstructionForm } from './instructionForm';
import { Placed, useWritingSession } from './placed';

export function EditLayer({ view }: DocumentLayerProps) {
  const session = useWritingSession(view);
  return session && <EditWindow view={view} edit={session.edit} boxOf={(range) => session.writing.rangeBox(range)} />;
}

/** 고른 글 아래의 창. 시키면 도는 것이 보이고, 답은 바로 본문에 들어가며 무엇이 왜 바뀌었는지 보인다 */
function EditWindow({ view, edit, boxOf }: { view: DocumentLayerProps['view']; edit: EditSession; boxOf: (range: EditState['range']) => ReturnType<NonNullable<ReturnType<typeof useWritingSession>>['writing']['rangeBox']> }) {
  const state = useObservable(edit.state);
  const [withLibrary, setWithLibrary] = useState(true);
  if (!state) return null;
  const { step, selected, instruction, range, given } = state;
  const close = () => {
    edit.close();
    view.focus();
  };
  return (
    <Placed view={view} boxOf={() => boxOf(range)} at={range} className="app-ai-edit" role="dialog" aria-label="AI 편집">
      <header>
        <strong>AI 편집</strong>
        <IconButton size="xs" label="닫기" onClick={close}><Icon name="close" size={12} /></IconButton>
      </header>
      {step.kind !== 'answered' && <blockquote>{selected}</blockquote>}
      {step.kind === 'failed' && <p className="app-ai-edit-failed" role="alert"><Failure error={step.error} /></p>}
      {(step.kind === 'asking' || step.kind === 'failed') && <InstructionForm key={step.kind} label="이 글을 어떻게 고칠까요?" groups={EDIT_GROUPS} initial={instruction} given={given.materials} options={<LibraryToggle uri={view.uri} isOn={withLibrary} onChange={setWithLibrary} />} onRun={(text, materials) => void edit.run(text, { materials, withLibrary })} onClose={close} />}
      {step.kind === 'running' && (
        <p className="app-ai-edit-running" role="status">
          <Spinner size="sm" label="고치는 중" /> 「{instruction}」 고치는 중
          <Button size="xs" variant="outline" onClick={() => edit.stop()}><Icon name="stop" size={10} /> 중지</Button>
        </p>
      )}
      {step.kind === 'answered' && (
        <>
          <Answer key={step.answer.text} selected={selected} answer={step.answer} />
          <footer>
            {step.applied ? (
              <>
                <Button size="xs" variant="outline" onClick={() => edit.revert()}><Icon name="undo" size={12} /> 실행 취소</Button>
                <Button size="xs" variant="primary" onClick={close}>완료</Button>
              </>
            ) : (
              <>
                <Button size="xs" variant="primary" onClick={() => edit.apply()}>다시 적용</Button>
                <Button size="xs" variant="ghost" onClick={close}>취소</Button>
              </>
            )}
            <Button size="xs" variant="outline" onClick={() => void edit.run(instruction)}><Icon name="refresh" size={12} /> 다시 시도</Button>
          </footer>
        </>
      )}
    </Placed>
  );
}

/** 이 문서의 서재에서 체크한 자료를 함께 읽을지 */
function LibraryToggle({ uri, isOn, onChange }: { uri: Uri; isOn: boolean; onChange: (isOn: boolean) => void }) {
  const count = useObservable(useService(ILibraryService).all).filter((source) => source.uri === uri && source.included).length;
  const hasLibrary = useService(IEntitlementService).has('library');
  if (!hasLibrary || count === 0) return null;
  return <Button size="xs" variant={isOn ? 'subtle' : 'ghost'} aria-pressed={isOn} title="서재에서 체크한 자료를 함께 읽기" onClick={() => onChange(!isOn)}><Icon name="library" size={12} /> 서재 {count}</Button>;
}

function Answer({ selected, answer: { text, changes } }: { selected: string; answer: EditAnswer }) {
  const [isCompared, setIsCompared] = useState(true);
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null);
  const spans = useMemo(() => compareWords(selected, text), [selected, text]);
  useEffect(() => setFeedback(null), [text]);
  const toggle = (value: 'up' | 'down') => setFeedback(feedback === value ? null : value);
  return (
    <>
      <div className="app-ai-edit-answer">
        {isCompared ? spans.map((span, index) => (span.kind === 'removed' ? <del key={index}>{span.text}</del> : span.kind === 'added' ? <ins key={index}>{span.text}</ins> : <span key={index}>{span.text}</span>)) : text}
      </div>
      <div className="app-ai-edit-tools">
        <Button size="xs" variant="ghost" aria-pressed={isCompared} onClick={() => setIsCompared(!isCompared)}>바뀐 곳 보기</Button>
        <IconButton size="xs" label="좋아요" aria-pressed={feedback === 'up'} onClick={() => toggle('up')}><Icon name="thumbs-up" size={12} /></IconButton>
        <IconButton size="xs" label="싫어요" aria-pressed={feedback === 'down'} onClick={() => toggle('down')}><Icon name="thumbs-down" size={12} /></IconButton>
      </div>
      {changes.length > 0 && (
        <Disclosure defaultOpen summary="무엇이 변경되었고 이유는">
          <ul>{changes.map(({ what, why }, index) => <li key={index}>{what}{why && <small>{why}</small>}</li>)}</ul>
        </Disclosure>
      )}
    </>
  );
}
