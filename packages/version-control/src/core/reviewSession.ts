import { reviewFile } from './fileReview';
import { createLinkCheck } from './links';
import { extension } from './paths';
import type { Annotation, DiffTools, FileContent, FileOperation, FileReview, ReviewChange, WorkspaceFile } from './types';
import { diffWorkspace } from './workspaceDiff';

export type Decision = 'accepted' | 'rejected';

export interface ReviewOptions {
  annotations?: readonly Annotation[];
  ignoreWhitespace?: boolean;
  /** 파일에 반영한 뒤 다시 견줄 때 앞의 것을 주면, 그대로 남은 변경의 수락과 봤다는 표시를 이어받는다 */
  previous?: ReviewState;
}

export interface ReviewState {
  files: readonly FileReview[];
  /** 파일 경로 → 변경 id → 결정. 없으면 아직 정하지 않은 것이고, 그대로 두면 받은 것과 같다 */
  decisions: ReadonlyMap<string, ReadonlyMap<string, Decision>>;
  viewed: ReadonlySet<string>;
  canUndo: boolean;
  ignoreWhitespace: boolean;
}

/**
 * 두 시점의 차이를 훑으며 변경마다 받을지 되돌릴지 정하는 자리.
 * 뒤의 시점이 지금 파일의 모습이므로, 파일에 할 일은 되돌리기뿐이다.
 */
export interface ReviewSession {
  getState(): ReviewState;
  subscribe(listener: () => void): () => void;
  /** 하나만 정할 수 없는 변경은 얽힌 것까지 함께 정한다. null이면 결정을 지운다 */
  decide(path: string, changeIds: readonly string[] | 'all', decision: Decision | null): void;
  decideAll(decision: Decision | null): void;
  /** 직전에 정한 것을 무른다 */
  undo(): void;
  setViewed(path: string, viewed: boolean): void;
  /** 되돌리기로 한 것을 파일에 반영할 일 */
  operations(): FileOperation[];
}

const signature = (change: ReviewChange) => `${change.kind}\n${change.target}\n${change.label}`;

function inherit(files: readonly FileReview[], previous: ReviewState | undefined): Pick<ReviewState, 'decisions' | 'viewed'> {
  const decisions = new Map<string, ReadonlyMap<string, Decision>>();
  for (const review of files) {
    const { path } = review.entry;
    const old = previous?.files.find((file) => file.entry.path === path);
    const accepted = new Set(old?.changes.filter((change) => previous!.decisions.get(path)?.get(change.id) === 'accepted').map(signature));
    const kept = review.changes.filter((change) => accepted.has(signature(change)));
    if (kept.length) decisions.set(path, new Map(kept.map((change) => [change.id, 'accepted'])));
  }
  return { decisions, viewed: new Set(files.map((file) => file.entry.path).filter((path) => previous?.viewed.has(path))) };
}

export function createReviewSession(before: readonly WorkspaceFile[], after: readonly WorkspaceFile[], options: ReviewOptions, tools: DiffTools): ReviewSession {
  const side = (files: readonly WorkspaceFile[]) => new Map(files.map((file) => [file.path, file.content]));
  const [old, now] = [side(before), side(after)];
  const metas = (files: Map<string, FileContent>) => Object.fromEntries([...files].map(([path, content]) => [path, { path, hash: tools.hash(content), size: content.length }]));
  const entries = diffWorkspace(metas(old), metas(now), (meta, from) => (from === 'before' ? old : now).get(meta.path)!);
  const checkLinks = createLinkCheck([...old.keys()], [...now.keys()]);

  const files = entries.map((entry) => {
    const [from, to] = [old.get(entry.oldPath ?? entry.path) ?? null, now.get(entry.path) ?? null];
    const brokenLinks = extension(entry.path) === 'md' && typeof to === 'string' ? checkLinks(entry.path, entry.oldPath ?? entry.path, typeof from === 'string' ? from : '', to) : [];
    return reviewFile({ entry, before: from, after: to, annotations: options.annotations ?? [], brokenLinks, ignoreWhitespace: options.ignoreWhitespace ?? false }, tools);
  });

  let state: ReviewState = { files, ...inherit(files, options.previous), canUndo: false, ignoreWhitespace: options.ignoreWhitespace ?? false };
  const history: Array<ReviewState['decisions']> = [];
  const listeners = new Set<() => void>();
  const set = (next: Partial<ReviewState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };

  const decided = (review: FileReview, ids: readonly string[], decision: Decision | null): ReadonlyMap<string, Decision> => {
    const result = new Map(state.decisions.get(review.entry.path));
    const queue = [...ids];
    const done = new Set<string>();
    while (queue.length) {
      const id = queue.pop()!;
      const change = review.changes.find((candidate) => candidate.id === id);
      if (!change || done.has(id)) continue;
      done.add(id);
      if (decision === null) result.delete(id);
      else result.set(id, decision);
      if (decision === 'rejected') queue.push(...review.changes.filter((other) => other.requires.includes(id)).map((other) => other.id));
      else queue.push(...change.requires.filter((other) => decision === 'accepted' || result.get(other) === 'rejected'));
    }
    return result;
  };
  const save = (updates: Iterable<[string, ReadonlyMap<string, Decision>]>) => {
    history.push(state.decisions);
    set({ decisions: new Map([...state.decisions, ...updates]), canUndo: true });
  };
  const idsOf = (review: FileReview) => review.changes.map((change) => change.id);

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    decide(path, changeIds, decision) {
      const review = files.find((file) => file.entry.path === path);
      if (review) save([[path, decided(review, changeIds === 'all' ? idsOf(review) : changeIds, decision)]]);
    },
    decideAll: (decision) => save(files.map((review) => [review.entry.path, decided(review, idsOf(review), decision)])),
    undo() {
      const previous = history.pop();
      if (previous) set({ decisions: previous, canUndo: history.length > 0 });
    },
    setViewed(path, isViewed) {
      const viewed = new Set(state.viewed);
      if (isViewed) viewed.add(path);
      else viewed.delete(path);
      set({ viewed });
    },
    operations: () =>
      files.flatMap((review): FileOperation[] => {
        const { path, oldPath } = review.entry;
        const rejected = new Set([...(state.decisions.get(path) ?? [])].filter(([, decision]) => decision === 'rejected').map(([id]) => id));
        if (rejected.size === 0) return [];
        if (review.before === null) return [{ type: 'delete', path, expected: review.after! }];
        if (review.after === null) return [{ type: 'write', path, content: review.before, expected: null }];
        const content = review.compose(rejected);
        if (rejected.has('path')) return [{ type: 'move', from: path, to: oldPath!, content, expected: review.after }];
        return [{ type: 'write', path, content, expected: review.after }];
      }),
  };
}
