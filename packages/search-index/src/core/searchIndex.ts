import type { Backlinks, IndexedFile, IndexRecord, IndexStatus, SearchIndex, SearchIndexOptions, TextQuery, TextResult } from '../contract/types';
import { findLines, placesOf } from './lines';
import { LinkGraph } from './linkGraph';
import { queryTerms, termsOf } from './terms';

/** 한 번에 읽고 담는 수. 사이마다 다른 일이 끼어들 틈이 생긴다 */
const BATCH = 32;
/** 이보다 많이 바뀌면 하나씩 보지 않고 전부 다시 훑는다 */
const MANY = 200;
const EMPTY = { links: [], headings: [], tags: [] } as const;

const isInside = (path: string, folder: string) => folder === '' || path === folder || path.startsWith(`${folder}/`);
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function createGate() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((done, failed) => {
    resolve = done;
    reject = failed;
  });
  return { promise, resolve, reject };
}

class Index implements SearchIndex {
  status: IndexStatus = { phase: 'indexing', done: 0, total: 0 };
  private readonly graph: LinkGraph;
  private readonly statusListeners = new Set<(status: IndexStatus) => void>();
  private readonly linkListeners = new Set<() => void>();
  /** 아직 뽑지 못했거나 그사이 바뀐 파일. 찾을 때 직접 읽는다 */
  private readonly stale = new Set<string>();
  /** 색인을 고치는 일은 차례로 한다 */
  private queue: Promise<unknown> = Promise.resolve();
  private readonly listed = createGate();
  private disposed = false;

  constructor(private readonly options: SearchIndexOptions) {
    this.graph = new LinkGraph(options.createResolver);
    // 여는 데 실패해도 기다리는 쪽이 없으면 조용히 둔다. 실패는 open()이 알린다
    this.listed.promise.catch(() => undefined);
  }

  onDidChange(listener: (status: IndexStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => void this.statusListeners.delete(listener);
  }
  onDidChangeLinks(listener: () => void): () => void {
    this.linkListeners.add(listener);
    return () => void this.linkListeners.delete(listener);
  }

  open(): Promise<void> {
    return this.run(async () => {
      try {
        const saved = await this.options.store.load();
        const files = await this.options.files.list('');
        const known = new Map(saved.map((record) => [record.path, record]));
        for (const { path } of files) this.graph.addName(path);
        const present = new Set(files.map(({ path }) => path));
        await this.forget(saved.filter(({ path }) => !present.has(path) || !this.options.extractorFor(path)).map(({ path }) => path));
        const changed: IndexedFile[] = [];
        for (const file of files) {
          if (!this.options.extractorFor(file.path)) continue;
          const record = known.get(file.path);
          if (record?.stamp === this.stampOf(file)) this.graph.set(record);
          else {
            changed.push(file);
            this.stale.add(file.path);
          }
        }
        this.listed.resolve();
        await this.index(changed);
      } catch (error) {
        this.listed.reject(error);
        throw error;
      }
    });
  }

  refresh(paths: readonly string[] = ['']): Promise<void> {
    const roots = paths.length > MANY ? [''] : [...new Set(paths)];
    // 다시 뽑기 전에 물어도 옛 색인을 믿지 않게 먼저 적어 둔다
    for (const path of roots) if (this.graph.record(path)) this.stale.add(path);
    return this.run(async () => {
      const found = new Map<string, IndexedFile>();
      for (const root of roots) for (const file of await this.options.files.list(root)) found.set(file.path, file);
      const names = this.graph.names;
      const gone = names.filter((path) => !found.has(path) && roots.some((root) => isInside(path, root)));
      const isNew = [...found.keys()].some((path) => !this.graph.has(path));
      for (const path of gone) this.graph.delete(path);
      for (const path of found.keys()) this.graph.addName(path);
      await this.forget(gone);
      const changed = [...found.values()].filter((file) => {
        if (!this.options.extractorFor(file.path)) return false;
        if (this.graph.record(file.path)?.stamp !== this.stampOf(file)) return true;
        this.stale.delete(file.path);
        return false;
      });
      for (const { path } of changed) this.stale.add(path);
      await this.index(changed);
      if (changed.length === 0 && (gone.length > 0 || isNew)) this.linksChanged();
    });
  }

  async search({ text, matchCase, limit, accepts = () => true, texts }: TextQuery, signal?: AbortSignal): Promise<TextResult> {
    if (!text) return { groups: [], truncated: false };
    await this.listed.promise;
    const terms = queryTerms(text);
    // 찾는 사이에 색인이 끝나도 빠지지 않게 먼저 적어 둔다
    const stale = [...this.stale];
    const possible = terms.length === 0 ? this.graph.names : [...new Set([...(await this.options.store.find(terms)), ...stale, ...(texts?.keys() ?? [])])].sort(byPath);
    const wanted = possible.filter((path) => (this.graph.has(path) || texts?.has(path)) && this.options.extractorFor(path) && accepts(path));
    const groups: TextResult['groups'] = [];
    let left = limit;
    for (let at = 0; at < wanted.length && left > 0; at += BATCH) {
      signal?.throwIfAborted();
      const contents = await Promise.all(wanted.slice(at, at + BATCH).map(async (path) => ({ path, content: texts?.get(path) ?? (await this.read(path)) })));
      for (const { path, content } of contents) {
        if (content === null || left <= 0) continue;
        const matches = findLines(content, { text, matchCase, limit: left });
        if (matches.length === 0) continue;
        left -= matches.reduce((sum, match) => sum + match.ranges.length, 0);
        groups.push({ path, matches });
      }
    }
    return { groups, truncated: left <= 0 };
  }

  async backlinks(path: string, texts?: TextQuery['texts']): Promise<Backlinks[]> {
    await this.settled();
    const candidates = new Set([...this.graph.linkedFrom(path), ...(texts?.keys() ?? [])]);
    candidates.delete(path);
    const found = await Promise.all(
      [...candidates].sort(byPath).map(async (from): Promise<Backlinks | null> => {
        const content = texts?.get(from) ?? (await this.read(from));
        if (content === null) return null;
        const { links, headings } = this.extract(from, content);
        const places = placesOf(content, links.filter((link) => this.graph.resolve(link.target, from) === path), headings);
        return places.length > 0 ? { path: from, places } : null;
      }),
    );
    return found.filter((item) => item !== null);
  }
  async links(path: string, text?: string) {
    await this.settled();
    if (text !== undefined) return this.extract(path, text).links.map(({ target }) => ({ target, path: this.graph.resolve(target, path) }));
    return [...this.graph.linksOf(path)];
  }
  async brokenLinks() {
    await this.settled();
    const found: { path: string; targets: string[] }[] = [];
    for (const { path } of this.graph.all) {
      const targets = [...new Set(this.graph.linksOf(path).filter((link) => link.path === null).map((link) => link.target))];
      if (targets.length > 0) found.push({ path, targets });
    }
    return found.sort((a, b) => byPath(a.path, b.path));
  }
  async tagged(tag: string): Promise<string[]> {
    await this.settled();
    const wanted = tag.replace(/^#/, '').toLowerCase();
    const has = (record: IndexRecord) => record.tags.some((each) => isInside(each.toLowerCase(), wanted));
    return wanted ? [...this.graph.all].filter(has).map(({ path }) => path).sort(byPath) : [];
  }
  async planMove(moves: Parameters<SearchIndex['planMove']>[0]) {
    await this.settled();
    return this.graph.planMove(moves);
  }

  dispose(): void {
    this.disposed = true;
    this.statusListeners.clear();
    this.linkListeners.clear();
    this.listed.reject(new Error('닫힌 색인입니다'));
  }

  private stampOf(file: IndexedFile): string {
    return `${this.options.version}|${file.stamp}`;
  }

  /** 맡긴 일을 모두 마칠 때까지. 앞의 일이 실패했어도 아는 만큼 답한다 */
  private async settled(): Promise<void> {
    await this.listed.promise;
    await this.queue.catch(() => undefined);
  }

  private run(work: () => Promise<void>): Promise<void> {
    const next = this.queue.then(async () => {
      if (!this.disposed) await work();
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async forget(paths: readonly string[]): Promise<void> {
    if (paths.length === 0) return;
    for (const path of paths) this.stale.delete(path);
    await this.options.store.remove(paths);
  }

  private async index(files: readonly IndexedFile[]): Promise<void> {
    for (let at = 0; at < files.length && !this.disposed; at += BATCH) {
      this.report({ phase: 'indexing', done: at, total: files.length });
      const read = await Promise.all(files.slice(at, at + BATCH).map(async (file) => ({ file, content: await this.options.files.read(file.path).catch((error: unknown) => (this.options.onError?.(error), undefined)) })));
      if (this.disposed) return;
      // 지금 읽지 못한 것은 적지 않고 남겨 둔다. 다음에 다시 뽑는다
      const entries = read.flatMap(({ file, content }) => (content === undefined ? [] : [{ file, content }])).map(({ file, content }) => {
        // 담을 글이 없는 파일(너무 큰 것)도 적어 두어 켤 때마다 다시 읽지 않는다
        const extracted = content === null ? EMPTY : this.extract(file.path, content);
        return { record: { path: file.path, stamp: this.stampOf(file), ...extracted }, terms: content === null ? [] : termsOf(content) };
      });
      await this.options.store.put(entries);
      for (const { record } of entries) {
        this.graph.set(record);
        this.stale.delete(record.path);
      }
      await pause();
    }
    this.report({ phase: 'ready', done: files.length, total: files.length });
    if (files.length > 0) this.linksChanged();
  }

  private read(path: string): Promise<string | null> {
    return this.options.files.read(path).catch(() => null);
  }
  private extract(path: string, content: string) {
    try {
      return this.options.extractorFor(path)?.(content) ?? EMPTY;
    } catch (error) {
      // 뽑지 못한 파일 하나 때문에 나머지를 멈추지 않는다
      this.options.onError?.(error);
      return EMPTY;
    }
  }

  private report(status: IndexStatus): void {
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }
  private linksChanged(): void {
    for (const listener of this.linkListeners) listener();
  }
}

export const createSearchIndex = (options: SearchIndexOptions): SearchIndex => new Index(options);
