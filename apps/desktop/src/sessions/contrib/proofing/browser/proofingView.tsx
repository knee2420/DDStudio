import { Pressable } from 'design-kit/core/inputs/pressable';
import type { Uri } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { useModelText } from '../../../../editor/browser/useModelText';
import { isMarkdown } from '../../../../editor/common/editorRegistry';
import type { ITextModel } from '../../../../editor/common/textModel';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService, useServices } from '../../../../platform/instantiation/browser/serviceContext';
import { AppError } from '../../../../platform/ipc/common/appError';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { PlanNotice } from '../../../../workbench/browser/planNotice';
import { IEditorService, OpenDocument } from '../../../../workbench/services/editor/common/editorService';
import { useTextModel } from '../../../../workbench/services/textfile/browser/useTextModel';
import { ShowChat } from '../../chat/common/chat';
import { IComposerContext } from '../../chat/common/chatService';
import { getProofChecks, onDidChangeProofChecks, placeOf, proofBlocks, runIdOf, type Finding, type ProofCheck, type ProofRun } from '../common/checks';
import { IProofingService } from './proofingService';

/** 열려 있는 문서를 갈래마다 살피고, 찾은 것을 하나씩 받거나 넘긴다 */
export function ProofingView() {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const active = useObservable(useService(IEditorService).active);
  const runs = useObservable(useService(IProofingService).runs);
  const uri = active?.uri && isMarkdown(active.uri) ? active.uri : null;
  const model = useTextModel(uri);
  if (!entitlements.has('ai.review') && !runs.some((run) => run.uri === uri)) return <PlanNotice feature="ai.review" detail="글의 근거, 논리, 출처, 말투, 맞춤법을 갈래마다 살펴 고칠 곳을 문서에 짚습니다." />;
  if (uri !== null && !model) return <div className="app-empty"><Spinner label="문서 여는 중" /></div>;
  if (!model) return <p className="app-empty">Markdown 문서를 열면 여기서 검토합니다</p>;
  return <Proofing key={uri} model={model} />;
}

function Proofing({ model }: { model: ITextModel }) {
  const { uri } = model;
  const proofing = useService(IProofingService);
  const services = useServices();
  const notifications = useService(INotificationService);
  const commands = useService(ICommandService);
  const context = useService(IComposerContext);
  const text = useModelText(model);
  const runs = useObservable(proofing.runs).filter((run) => run.uri === uri);
  const running = useObservable(proofing.running);
  const start = async (checks: readonly ProofCheck[]) => {
    try {
      for (const check of checks) await proofing.run(uri, check);
    } catch (error) {
      if (AppError.from(error).code !== 'cancelled') notifications.error(error, '검토하지 못했습니다');
    }
  };
  const chat = () => {
    context.add({ kind: 'document', role: 'verify', target: { uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) } });
    commands.run(ShowChat);
  };
  const [checksVersion, setChecksVersion] = useState(0);
  useEffect(() => {
    const sub = onDidChangeProofChecks(() => setChecksVersion((v) => v + 1));
    return () => sub.dispose();
  }, []);
  const checks = useMemo(() => getProofChecks(services, uri, text), [services, uri, text, checksVersion]);
  const isBusy = checks.some(({ id }) => running.has(runIdOf(uri, id)));
  return (
    <div className="app-proofing">
      <header><strong>{baseName(uri)}</strong><Button size="xs" variant="outline" disabled={isBusy} onClick={() => void start(checks)}>모두 검토</Button></header>
      {checks.map((check) => (
        <Check key={check.id} check={check} uri={uri} text={text} run={runs.find((each) => each.check === check.id)} onRun={() => void start([check])} />
      ))}
      <footer><Button size="xs" variant="ghost" onClick={chat}><Icon name="chat" size={12} /> 대화에서 이어서 검토하기</Button></footer>
    </div>
  );
}

function Check({ check, uri, text, run, onRun }: { check: ProofCheck; uri: Uri; text: string; run: ProofRun | undefined; onRun: () => void }) {
  const proofing = useService(IProofingService);
  const progress = useObservable(proofing.running).get(runIdOf(uri, check.id));
  const changed = useMemo(() => {
    const seen = new Set(run?.seen);
    return run ? proofBlocks(uri, text).filter(({ hash }) => !seen.has(hash)).length : 0;
  }, [uri, text, run]);
  const open = run?.findings.filter(({ status }) => status === 'open') ?? [];
  const ignored = run?.findings.filter(({ status }) => status === 'ignored') ?? [];
  return (
    <section aria-label={check.title}>
      <header>
        <h4>{check.title}{open.length > 0 && <Badge variant="accent">{open.length}</Badge>}</h4>
        {progress ? (
          <span><Spinner label="검토하는 중" />{progress.total > 1 && <small>{progress.done + 1}/{progress.total}</small>}<Button size="xs" variant="ghost" onClick={() => proofing.stop(uri, check.id)}>그만두기</Button></span>
        ) : (
          <Button size="xs" variant={run ? 'ghost' : 'subtle'} onClick={onRun}>{!run ? '검토하기' : changed > 0 ? `바뀐 ${changed}곳만` : '다시 검토'}</Button>
        )}
      </header>
      {!run && <p>{check.detail}</p>}
      {run && open.length === 0 && !progress && <p className="app-proof-ok"><Icon name="check" size={13} /> {run.findings.length === 0 ? '고칠 곳을 찾지 못했습니다' : '모두 살폈습니다'} <time>{new Date(run.ranAt).toLocaleString('ko', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time></p>}
      {run && <ul>{open.map((finding) => <FindingCard key={finding.findingId} run={run} finding={finding} text={text} />)}</ul>}
      {run && ignored.length > 0 && (
        <Disclosure summary={`넘긴 것 ${ignored.length}`}><ul>{ignored.map((finding) => <li key={finding.findingId}><p>{finding.problem}</p><Button size="xs" variant="ghost" onClick={() => void proofing.setStatus(run.runId, finding.findingId, 'open')}>다시 보기</Button></li>)}</ul></Disclosure>
      )}
    </section>
  );
}

function FindingCard({ run, finding, text }: { run: ProofRun; finding: Finding; text: string }) {
  const proofing = useService(IProofingService);
  const commands = useService(ICommandService);
  const context = useService(IComposerContext);
  const notifications = useService(INotificationService);
  const isActive = useObservable(proofing.active) === finding.findingId;
  const card = useRef<HTMLLIElement>(null);
  useEffect(() => void (isActive && card.current?.scrollIntoView({ block: 'nearest' })), [isActive]);
  const isGone = placeOf(text, finding) === null;
  const target = { uri: run.uri, sourceId: null, snapshotId: null, anchor: finding.anchor, label: baseName(run.uri) };
  const show = () => {
    proofing.active.set(finding.findingId);
    commands.run(OpenDocument, { target });
  };
  const tell = (error: unknown) => notifications.error(error);
  const ask = () => {
    context.add({ kind: 'selection', role: 'verify', target, preview: finding.quote });
    commands.run(ShowChat);
  };
  return (
    <li ref={card} className="app-finding" aria-current={isActive || undefined}>
      <Pressable disabled={isGone} title="문서에서 보기" onClick={show}>{finding.fix === null ? <q>{finding.quote}</q> : <><del>{finding.quote}</del> <ins>{finding.fix || '(지움)'}</ins></>}</Pressable>
      <p>{finding.problem}</p>
      <div>
        {isGone ? <small>글이 바뀌었습니다</small> : finding.fix !== null && <Button size="xs" variant="primary" onClick={() => proofing.accept(run.runId, finding.findingId).catch(tell)}>받기</Button>}
        <Button size="xs" variant="ghost" onClick={() => proofing.setStatus(run.runId, finding.findingId, 'ignored').catch(tell)}>넘기기</Button>
        {!isGone && <Button size="xs" variant="ghost" title="이 부분을 대화에 붙이기" onClick={ask}>대화로</Button>}
      </div>
    </li>
  );
}
