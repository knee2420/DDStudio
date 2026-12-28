import type { GateCandidateInput, GateContext, GateReport, RegexSpec } from '../contract/harness';
import type { PackLoader } from './packLoader';

/**
 * 순수 Markdown · Outline · Resource 제안 품질 검증 게이트 (`harness-kit/gates` 대응).
 * - `authoring.scope`: 대상 존재/범위 이탈/잠금/분량 상한/restyle 수치·어휘 보존
 * - `authoring.restore`: 이력 원문 일치 확인
 * - `authoring.diversity`: 후보 간 트라이그램 유사도 중복 차단
 * - `resource.sources_read`: 선언된 `res:` 출처 실제 열람 여부
 * - `resource.sources_declared`: compose 모드 출처 선언 여부
 * - `resource.unsourced_numbers`: 근거 말뭉치에 없는 수치 경고
 * (레퍼런스 분석 · vdoc · 2D 조판 게이트는 완전히 제외됨)
 */

interface PreparedCandidate {
  readonly index: number;
  readonly tag: string;
  readonly targets: Readonly<Record<string, string>>;
  readonly sources: readonly string[];
  text: string;
}

interface MutableReport {
  errors: string[];
  warnings: string[];
  notes: string[];
}

interface GateLexicon {
  readonly number: RegExp;
  readonly word: RegExp;
}

function normalizeWs(text: string): string {
  return text.replace(/\s+/g, '');
}

function stripHtmlOrMarkdownNoise(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/[`*_~#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractNumbers(text: string, numberRx: RegExp): Set<string> {
  const rx = new RegExp(numberRx.source, numberRx.flags.includes('g') ? numberRx.flags : `${numberRx.flags}g`);
  const out = new Set<string>();
  for (const m of text.matchAll(rx)) {
    const token = m[0].replace(/\s+/g, '');
    const digits = token.replace(/[^\d.]/g, '');
    if (digits.replace(/\./g, '').length >= 2 || !/\d$/.test(token)) {
      out.add(token.replace(/,/g, ''));
    }
  }
  return out;
}

function numCore(token: string): string {
  return token.replace(/[^\d.]/g, '');
}

export function trigramJaccard(a: string, b: string): number {
  const na = normalizeWs(a);
  const nb = normalizeWs(b);
  if (na.length < 3 || nb.length < 3) {
    return na && nb && na === nb ? 1 : 0;
  }
  const ga = new Set<string>();
  for (let i = 0; i <= na.length - 3; i += 1) ga.add(na.slice(i, i + 3));
  const gb = new Set<string>();
  for (let i = 0; i <= nb.length - 3; i += 1) gb.add(nb.slice(i, i + 3));
  let inter = 0;
  for (const g of ga) {
    if (gb.has(g)) inter += 1;
  }
  const union = ga.size + gb.size - inter;
  return union === 0 ? 0 : inter / union;
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

function readLexicon(loader: PackLoader): GateLexicon {
  const raw = loader.data<{ proposal: { number: RegexSpec; word: RegexSpec } }>('core:lexicon/ko.json').proposal;
  return {
    number: loader.compileRegex(raw.number),
    word: loader.compileRegex(raw.word),
  };
}

function extractWords(text: string, wordRx: RegExp): Set<string> {
  const rx = new RegExp(wordRx.source, wordRx.flags.includes('g') ? wordRx.flags : `${wordRx.flags}g`);
  const out = new Set<string>();
  for (const m of text.matchAll(rx)) out.add(m[0]);
  return out;
}

type CandidateGateFn = (
  loader: PackLoader,
  lex: GateLexicon,
  corpusNums: ReadonlySet<string>,
  ctx: GateContext,
  cand: PreparedCandidate,
  report: MutableReport,
) => void;

type FinalGateFn = (
  loader: PackLoader,
  cands: readonly PreparedCandidate[],
  report: MutableReport,
) => void;

const scopeGate: CandidateGateFn = (loader, lex, _corpusNums, ctx, cand, report) => {
  const keptFloor = loader.proposalConfig().thresholds.restyleKeptWords;
  const texts: string[] = [];

  for (const [tid, proposed] of Object.entries(cand.targets)) {
    const existing = ctx.targets[tid];
    if (!existing) {
      report.errors.push(loader.message('authoring:messages.json', 'gates.targetMissing', { tag: cand.tag, tid }));
      continue;
    }
    if (ctx.allowedTargets && !ctx.allowedTargets.has(tid)) {
      report.errors.push(loader.message('authoring:messages.json', 'gates.outOfTarget', { tag: cand.tag, tid, target: ctx.targetLabel }));
    }
    if (ctx.scopeTargets && !ctx.scopeTargets.has(tid)) {
      report.errors.push(loader.message('authoring:messages.json', 'gates.outOfScope', { tag: cand.tag, tid, scope: ctx.scopeLabel }));
    }
    if (existing.locked) {
      report.errors.push(loader.message('authoring:messages.json', 'gates.locked', { tag: cand.tag, tid }));
    }
    const newText = stripHtmlOrMarkdownNoise(proposed);
    if (existing.maxChars && newText.length > existing.maxChars) {
      report.errors.push(
        loader.message('authoring:messages.json', 'gates.tooLong', { tag: cand.tag, tid, chars: newText.length, limit: existing.maxChars }),
      );
    }
    texts.push(newText);

    const oldText = stripHtmlOrMarkdownNoise(existing.content);
    if (ctx.mode === 'restyle' && oldText) {
      const oldNums = new Set([...extractNumbers(oldText, lex.number)].map(numCore));
      const newNums = new Set([...extractNumbers(newText, lex.number)].map(numCore));
      const lost = [...oldNums].filter((n) => !newNums.has(n)).sort();
      if (lost.length > 0) {
        report.errors.push(
          loader.message('authoring:messages.json', 'gates.restyleLostNumbers', { tag: cand.tag, tid, nums: lost.slice(0, 6).join(', ') }),
        );
      }
      const oldWords = extractWords(oldText, lex.word);
      const newWords = extractWords(newText, lex.word);
      let shared = 0;
      for (const w of oldWords) {
        if (newWords.has(w)) shared += 1;
      }
      const kept = shared / Math.max(1, oldWords.size);
      if (kept < keptFloor) {
        report.warnings.push(
          loader.message('authoring:messages.json', 'gates.restyleKept', { tag: cand.tag, tid, keptPct: Math.round(kept * 100) }),
        );
      }
    }
  }
  cand.text = texts.join('\n');
};

const restoreGate: CandidateGateFn = (loader, _lex, _corpusNums, ctx, cand, report) => {
  if (ctx.mode !== 'restore') return;
  const histSources = cand.sources.filter((s) => s.startsWith('rev:') || s.startsWith('orig:'));
  const srcTexts = (ctx.resolveHistoryTexts?.(histSources) ?? []).map(stripHtmlOrMarkdownNoise).filter(Boolean);
  if (srcTexts.length === 0) {
    report.errors.push(loader.message('authoring:messages.json', 'gates.restoreNoSource', { tag: cand.tag }));
    return;
  }
  const candNorm = normalizeWs(cand.text);
  const matched = srcTexts.some((t) => {
    const tn = normalizeWs(t);
    return candNorm === tn || candNorm.includes(tn);
  });
  if (!matched) {
    const best = Math.max(...srcTexts.map((t) => trigramJaccard(cand.text, t)), 0);
    report.errors.push(
      loader.message('authoring:messages.json', 'gates.restoreDiffers', { tag: cand.tag, bestPct: Math.round(best * 100) }),
    );
  }
};

const sourcesReadGate: CandidateGateFn = (loader, _lex, _corpusNums, ctx, cand, report) => {
  const normalizedRead = [...ctx.readPaths].map(normalizePath);
  for (const src of cand.sources) {
    if (!src.startsWith('res:')) continue;
    const rawPath = src.slice(4).split('#')[0] ?? '';
    const normPath = normalizePath(rawPath);
    const wasRead = normalizedRead.some((rp) => rp === normPath || rp.endsWith(`/${normPath}`) || rp.endsWith(normPath));
    if (!wasRead) {
      report.warnings.push(loader.message('resource:messages.json', 'gates.notRead', { tag: cand.tag, path: rawPath }));
    }
  }
};

const sourcesDeclaredGate: CandidateGateFn = (loader, _lex, _corpusNums, ctx, cand, report) => {
  if (ctx.mode === 'compose' && cand.sources.length === 0) {
    report.warnings.push(loader.message('resource:messages.json', 'gates.noSources', { tag: cand.tag }));
  }
};

const unsourcedNumbersGate: CandidateGateFn = (loader, lex, corpusNums, ctx, cand, report) => {
  if (ctx.mode === 'restore') return;
  const missing = [...extractNumbers(cand.text, lex.number)].filter((n) => !corpusNums.has(numCore(n))).sort();
  if (missing.length > 0) {
    report.warnings.push(
      loader.message('resource:messages.json', 'gates.unsourcedNumbers', { tag: cand.tag, nums: missing.slice(0, 8).join(', ') }),
    );
  }
};

const diversityGate: FinalGateFn = (loader, cands, report) => {
  const limit = loader.proposalConfig().thresholds.diversity;
  for (let i = 0; i < cands.length; i += 1) {
    for (let j = i + 1; j < cands.length; j += 1) {
      const sim = trigramJaccard(cands[i]!.text, cands[j]!.text);
      if (sim > limit) {
        report.errors.push(
          loader.message('authoring:messages.json', 'gates.duplicate', {
            i: i + 1,
            j: j + 1,
            simPct: Math.round(sim * 100),
          }),
        );
      }
    }
  }
};

const CANDIDATE_GATES: Readonly<Record<string, CandidateGateFn>> = {
  'authoring.scope': scopeGate,
  'authoring.restore': restoreGate,
  'resource.sources_read': sourcesReadGate,
  'resource.sources_declared': sourcesDeclaredGate,
  'resource.unsourced_numbers': unsourcedNumbersGate,
};

const FINAL_GATES: Readonly<Record<string, FinalGateFn>> = {
  'authoring.diversity': diversityGate,
};

export function runProposalGates(
  loader: PackLoader,
  ctx: GateContext,
  candidates: readonly GateCandidateInput[],
): GateReport {
  const cfg = loader.proposalConfig();
  for (const name of [...cfg.candidateGates, ...cfg.finalGates]) {
    if (!(name in CANDIDATE_GATES) && !(name in FINAL_GATES)) {
      throw new Error(`선언된 검증 게이트가 등록되어 있지 않습니다: ${name}`);
    }
  }

  const lex = readLexicon(loader);
  const corpusNums = new Set([...extractNumbers(ctx.corpus, lex.number)].map(numCore));
  const report: MutableReport = { errors: [], warnings: [], notes: [] };
  const prepared: PreparedCandidate[] = [];

  for (let i = 0; i < candidates.length; i += 1) {
    const raw = candidates[i]!;
    const baseTag = loader.message('authoring:messages.json', 'gates.tag', { n: i + 1 });
    const tag = raw.title
      ? baseTag + loader.message('authoring:messages.json', 'gates.tagTitle', { title: raw.title })
      : baseTag;

    if (!raw.targets || Object.keys(raw.targets).length === 0) {
      report.errors.push(loader.message('authoring:messages.json', 'gates.emptyTargets', { tag }));
      continue;
    }

    const cand: PreparedCandidate = {
      index: i,
      tag,
      targets: raw.targets,
      sources: raw.sources ?? [],
      text: '',
    };

    for (const gateName of cfg.candidateGates) {
      CANDIDATE_GATES[gateName]?.(loader, lex, corpusNums, ctx, cand, report);
    }
    prepared.push(cand);
  }

  for (const gateName of cfg.finalGates) {
    FINAL_GATES[gateName]?.(loader, prepared, report);
  }

  return {
    ok: report.errors.length === 0,
    errors: report.errors,
    warnings: report.warnings,
    notes: report.notes,
  };
}
