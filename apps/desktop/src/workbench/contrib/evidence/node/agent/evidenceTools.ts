import { Claim, ClaimId, CompareItem, ExcerptCard, Verdict, type Anchor, type Link } from 'contracts';
import { z } from 'zod';
import { createId } from '../../../../../base/common/ids';
import { locate, quoteAt } from '../../../../../editor/common/anchors';
import { readBlocks } from '../../../../../editor/common/documentText';
import { isOutline } from '../../../../../editor/common/editorRegistry';
import { ensureMarkdownEngine } from '../../../../../editor/common/markdownEngine';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { ISnapshotHostService } from '../../../../../platform/snapshots/common/snapshots';
import { IMarkHostService } from '../../../marks/common/markHost';
import { plain } from '../../../marks/common/placeMark';
import { ISourceHostService } from '../../../sources/common/sourceHost';
import { requireSources } from '../../../sources/common/agent/sourceAccess';
import { IEvidenceHostService, VERDICTS } from '../../common/evidence';
import { checkVerdict, missingNumbers } from './checkVerdict';

/** 주장의 자리와 그 글. 글이 바뀌어도 다시 찾도록 앞뒤 글과 함께 적는다 */
function placeInDocument(uri: string, text: string, anchor: Anchor): { anchor: Anchor; quote: string } | null {
  if (isOutline(uri)) {
    if (anchor.kind !== 'node') return null;
    const block = readBlocks(uri, text).find(({ nodeId }) => nodeId === anchor.nodeId);
    if (!block) return null;
    return { anchor, quote: anchor.range ? block.text.slice(anchor.range.start, anchor.range.end) : block.text };
  }
  const span = locate(uri, text, anchor);
  return span && { anchor: quoteAt(text, span), quote: text.slice(span.start, span.end) };
}

registerAgentTool({
  id: 'claims.save',
  title: '주장 맡기기',
  description: '내 글의 문장을 홀로 읽어도 뜻이 통하는 주장으로 나눠 맡긴다. 채워야 할 빈칸(언제, 무엇을 잰 것, 숫자)과 무엇이 나오면 틀린 말인지(falseIf)를 함께 적는다. claimId를 비우면 새 번호를 준다',
  input: { claims: z.array(Claim.omit({ claimId: true, taskId: true, quote: true, state: true }).extend({ claimId: ClaimId.nullable().default(null) })).min(1).max(200) },
  output: { claims: z.array(Claim), failed: z.array(CompareItem) },
  access: 'record',
  say: { doing: '주장 적어 두는 중', done: ({ claims, failed }) => `주장 ${claims.length} · 근거 필요 ${claims.filter((claim) => claim.needs).length}${failed.length > 0 ? ` · 자리를 못 찾음 ${failed.length}` : ''}` },
  async run(accessor, { claims: given }, call) {
    await ensureMarkdownEngine();
    const evidence = accessor.get(IEvidenceHostService);
    const snapshots = accessor.get(ISnapshotHostService);
    const before = new Map((await evidence.getClaims(given.flatMap((claim) => claim.claimId ?? []))).map((claim) => [claim.claimId, claim]));
    const claims: Claim[] = [];
    const failed: CompareItem[] = [];
    for (const claim of given) {
      const refuse = (note: string) => failed.push({ label: claim.text.slice(0, 60), refs: [], target: claim.target, ok: false, note });
      const { uri, anchor } = claim.target;
      if (uri === null || anchor === null) {
        refuse('내 글의 어디인지 있어야 합니다');
        continue;
      }
      call.scope.requireRead(uri);
      const known = claim.claimId === null ? undefined : before.get(claim.claimId);
      if (known && known.taskId !== call.taskId) throw new AppError('denied', '다른 일에서 나눈 주장입니다');
      const { content } = await snapshots.read(call.taskId, uri);
      const placed = placeInDocument(uri, content, anchor);
      if (!placed) {
        refuse('내 글에서 그 자리를 찾지 못했습니다');
        continue;
      }
      claims.push({ ...claim, claimId: claim.claimId ?? createId('claim'), taskId: call.taskId, quote: placed.quote, target: { ...claim.target, anchor: placed.anchor }, state: known?.state ?? 'open' });
    }
    await evidence.putClaims(claims);
    if (failed.length > 0) call.finishAs('partial', failed[0]!.note ?? undefined);
    call.report({ items: claims.map((claim) => ({ label: claim.text.slice(0, 80), target: claim.target, status: 'done', note: claim.needs ? claim.why : `근거 필요 없음 · ${claim.why}` })) });
    return { claims, failed };
  },
});

registerAgentTool({
  id: 'verdict.save',
  title: '판정 맡기기',
  description: '직접 연 원문(viewingIds)과 짚은 마킹(markIds)으로 주장을 판정한다. 주장의 빈칸마다 주장의 말과 원문의 말을 견준다. 프로그램이 검사해서 떨어지면 까닭을 돌려준다. 두 번 떨어지면 「판정 못 함」이 된다',
  input: { verdict: Verdict.omit({ verdictId: true, agentId: true }) },
  output: { verdict: Verdict.nullable(), problems: z.array(CompareItem) },
  access: 'record',
  say: { doing: '판정 검사하는 중', done: ({ verdict, problems }) => (verdict ? `${VERDICTS[verdict.result].label} · 검사 지남` : `받지 않음 · ${problems[0]?.note ?? ''}`) },
  async run(accessor, { verdict: given }, call) {
    const evidence = accessor.get(IEvidenceHostService);
    const store = accessor.get(IMarkHostService);
    const [claim] = await evidence.getClaims([given.claimId]);
    if (!claim) throw new AppError('not_found', '없는 주장입니다');
    if (claim.target.uri !== null) call.scope.requireRead(claim.target.uri);
    if (given.secondOf !== null && !(await evidence.verdictsOf([given.claimId])).some((before) => before.verdictId === given.secondOf)) throw new AppError('invalid', '이 주장의 앞 판정이 아닙니다');
    const verdict: Verdict = { ...given, verdictId: createId('verdict'), agentId: call.agentId };
    const marks = await store.getMarks(verdict.markIds);
    const problems = checkVerdict({ verdict, claim, viewings: await accessor.get(ISourceHostService).getViewings(verdict.viewingIds), marks, agentId: call.agentId, taskId: call.taskId });
    call.report({ target: claim.target });
    if (problems.length > 0) {
      if (evidence.countFailure(claim.claimId) >= 2) await evidence.putClaims([{ ...claim, state: 'given_up' }]);
      call.finishAs('blocked', problems[0]!.note ?? undefined);
      call.report({ items: problems.map((problem) => ({ label: problem.label, target: null, status: 'blocked', note: problem.note })) });
      return { verdict: null, problems };
    }
    await evidence.putVerdict(verdict);
    await evidence.putClaims([{ ...claim, state: 'judged' }]);
    const relation = verdict.result === 'opposed' ? '반대' : verdict.result === 'conflicting' ? '어긋남' : '근거';
    await store.putLinks(marks.map((mark): Link => ({ linkId: `${claim.claimId}:${mark.markId}`, from: { kind: 'claim', id: claim.claimId }, to: { kind: 'mark', id: mark.markId }, relation, note: verdict.reason, state: 'ok' })));
    call.report({ items: verdict.comparisons.map((comparison) => ({ label: `${comparison.name} : ${comparison.claimSays}`, target: null, status: comparison.same ? 'done' : 'partial', note: comparison.sourceSays ?? '원문에 없음' })) });
    return { verdict, problems: [] };
  },
});

registerAgentTool({
  id: 'cards.save',
  title: '발췌 카드 맡기기',
  description: '마킹을 묶어 카드로 만든다. 인용한 글은 앱이 마킹에서 채운다. conditions의 값과 meaning의 숫자는 마킹한 글에 있어야 한다',
  input: { cards: z.array(ExcerptCard.omit({ cardId: true, quotes: true }).extend({ cardId: z.string().nullable().default(null) })).min(1).max(100) },
  output: { cards: z.array(ExcerptCard), failed: z.array(CompareItem) },
  access: 'record',
  say: { doing: ({ cards }) => `카드 ${cards.length}장 · 마킹과 견주는 중`, done: ({ cards, failed }) => `맞음 ${cards.length}${failed.length > 0 ? ` · 마킹에 없는 말 ${failed.length}` : ''}` },
  async run(accessor, { cards: given }, call) {
    await requireSources(accessor, call, [...new Set(given.map((card) => card.sourceId))]);
    const store = accessor.get(IMarkHostService);
    const cards: ExcerptCard[] = [];
    const failed: CompareItem[] = [];
    for (const card of given) {
      const marks = await store.getMarks(card.markIds);
      const refuse = (note: string) => failed.push({ label: card.meaning.slice(0, 60), refs: card.markIds.map((id) => ({ kind: 'mark', id })), target: null, ok: false, note });
      if (marks.length === 0) refuse('묶은 마킹이 없습니다');
      else if (marks.length !== new Set(card.markIds).size || marks.some((mark) => mark.sourceId !== card.sourceId)) refuse('이 자료의 마킹이 아닙니다');
      else {
        const quotes = marks.map((mark) => mark.quote);
        const whole = quotes.join(' ');
        const added = card.conditions.filter((field) => field.value && !plain(whole).includes(plain(field.value)));
        const numbers = missingNumbers(card.meaning, whole);
        if (added.length > 0) refuse(`마킹에 없는 말입니다: ${added.map((field) => field.value).join(', ')}`);
        else if (numbers.length > 0) refuse(`마킹에 없는 숫자입니다: ${numbers.join(', ')}`);
        else cards.push({ ...card, cardId: card.cardId ?? createId('card'), quotes });
      }
    }
    await accessor.get(IEvidenceHostService).putCards(cards);
    await store.putLinks(cards.flatMap((card) => card.markIds.map((id): Link => ({ linkId: `${card.cardId}:${id}`, from: { kind: 'card', id: card.cardId }, to: { kind: 'mark', id }, relation: '근거', note: null, state: 'ok' }))));
    if (failed.length > 0) call.finishAs(cards.length > 0 ? 'partial' : 'blocked', failed[0]!.note ?? undefined);
    return { cards, failed };
  },
});
