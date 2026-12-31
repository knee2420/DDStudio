import type { AskOptions, Backlinks, Extractor, IndexedFile, IndexRecord, IndexStatus, SearchIndex, LineMatch, SearchIndexOptions, TextQuery, TextResult } from '../contract/types';
import { findLines, firstLine, placesOf } from './lines';
import { LinkGraph } from './linkGraph';
import { parseQuery } from './query';
import { queryTerms, termsOf } from './terms';

/** 한 번에 읽고 담는 수. 사이마다 다른 일이 끼어들 틈이 생긴다 */
const BATCH = 32;
/** 오래 걸리는 색인은 도중에도 링크를 알린다. 처음은 이만큼 뒤에, 그다음부터는 두 배씩 늦춘다 */
const FIRST_NEWS = 1000;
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
    this.graph = new LinkGraph(options.createResolver, options.linkKeys);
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

  async query(query: TextQuery, signal?: AbortSignal): Promise<TextResult> {
    const { words, filters } = parseQuery(query.text);
    // 낱말 하나뿐이면 그대로 찾는다
    if (filters.length === 0 && words.length <= 1) return this.search({ ...query, text: words[0] ?? '' }, signal);
    // 태그는 뽑아 둔 것을 보므로 색인이 끝나기를 기다린다
    await (filters.some(({ by }) => by === 'tag') ? this.settled() : this.listed.promise);
    const stale = [...this.stale];
    const fold = (text: string) => (query.matchCase ? text : text.toLowerCase());
    const tagged = new Map(await Promise.all(filters.filter(({ by }) => by === 'tag').map(async ({ text }) => [text, new Set(await this.tagged(text))] as const)));
    const fits = (path: string) =>
      (query.accepts?.(path) ?? true) &&
      filters.every(({ by, text, not }) => {
        if (by === 'word') return true;
        const has = by === 'tag' ? tagged.get(text)!.has(path) : (by === 'file' ? path.slice(path.lastIndexOf('/') + 1) : path).toLowerCase().includes(text.toLowerCase());
        return has !== not;
      });
    const terms = [...new Set(words.flatMap(queryTerms))];
    const possible = terms.length === 0 ? this.graph.names : [...new Set([...(await this.options.store.find(terms)), ...stale, ...(query.texts?.keys() ?? [])])].sort(byPath);
    const without = filters.filter(({ by, not }) => by === 'word' && not).map(({ text }) => fold(text));
    // 찾을 말이 없으면 태그가 적힌 줄을, 그것도 없으면 첫 줄을 보인다
    const shown = words.length > 0 ? words : filters.filter(({ by, not }) => by === 'tag' && !not).map(({ text }) => `#${text}`);
    const groups: TextResult['groups'] = [];
    let left = query.limit;
    for (const path of possible) {
      if (left <= 0) break;
      signal?.throwIfAborted();
      if (!(this.graph.has(path) || query.texts?.has(path)) || !this.options.extractorFor(path) || !fits(path)) continue;
      const content = query.texts?.get(path) ?? (await this.read(path));
      if (content === null) continue;
      const folded = fold(content);
      if (!words.every((word) => folded.includes(fold(word))) || without.some((word) => folded.includes(word))) continue;
      const byLine = new Map<number, LineMatch>();
      for (const text of shown) {
        for (const match of findLines(content, { text, matchCase: query.matchCase && words.length > 0, limit: left })) {
          const same = byLine.get(match.line);
          if (!same) byLine.set(match.line, match);
          else if (same.text === match.text) same.ranges = [...same.ranges, ...match.ranges].sort((a, b) => a[0] - b[0]);
        }
      }
      // `#`으로 적지 않은 태그의 줄
      if (words.length === 0 && shown.length > 0) {
        const places = (this.extract(path, content).tagPlaces ?? []).filter(({ tag }) => shown.some((text) => isInside(tag.toLowerCase(), text.replace(/^#+/, '').toLowerCase())));
        for (const { line, text, ranges } of placesOf(content, places, [])) if (!byLine.has(line)) byLine.set(line, { line, text, ranges });
      }
      const matches = byLine.size > 0 ? [...byLine.values()].sort((a, b) => a.line - b.line) : [firstLine(content)];
      left -= matches.length;
      groups.push({ path, matches });
    }
    return { groups, truncated: left <= 0 };
  }
  async tags(options?: AskOptions) {
    await this.answerable(options);
    const counts = new Map<string, number>();
    for (const { tags } of this.graph.all) for (const tag of new Set(tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || byPath(a.tag, b.tag));
  }

  async backlinks(path: string, { texts, ...options }: AskOptions & Pick<TextQuery, 'texts'> = {}): Promise<Backlinks[]> {
    await this.answerable(options);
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
  async links(path: string, { text: given, ...options }: AskOptions & { text?: string } = {}) {
    await this.answerable(options);
    const text = given ?? (this.stale.has(path) ? ((await this.read(path)) ?? undefined) : undefined);
    if (text !== undefined) return this.extract(path, text).links.map(({ target }) => ({ target, path: this.graph.resolve(target, path) }));
    return [...this.graph.linksOf(path)];
  }
  async allLinks(options?: AskOptions) {
    await this.answerable(options);
    return [...this.graph.all].flatMap(({ path: from }) => [...new Set(this.graph.linksOf(from).flatMap((link) => link.path ?? []))].map((to) => ({ from, to })));
  }
  async brokenLinks(options?: AskOptions) {
    await this.answerable(options);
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

  /** 답할 수 있을 때까지. 파일의 이름은 어느 쪽이든 모두 안 뒤에 답한다 */
  private answerable({ partial = false }: AskOptions = {}): Promise<void> {
    return partial ? this.listed.promise : this.settled();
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
    let wait = FIRST_NEWS;
    let next = performance.now() + wait;
    for (let at = 0; at < files.length && !this.disposed; at += BATCH) {
      this.report({ phase: 'indexing', done: at, total: files.length });
      const read = await Promise.all(files.slice(at, at + BATCH).map(async (file) => ({ file, content: await this.options.files.read(file.path).catch((error: unknown) => (this.options.onError?.(error), undefined)) })));
      if (this.disposed) return;
      // 지금 읽지 못한 것은 적지 않고 남겨 둔다. 다음에 다시 뽑는다
      const entries = read.flatMap(({ file, content }) => (content === undefined ? [] : [{ file, content }])).map(({ file, content }) => {
        // 담을 글이 없는 파일(너무 큰 것)도 적어 두어 켤 때마다 다시 읽지 않는다
        const { links, headings, tags } = content === null ? EMPTY : this.extract(file.path, content);
        return { record: { path: file.path, stamp: this.stampOf(file), links, headings, tags }, terms: content === null ? [] : termsOf(content) };
      });
      await this.options.store.put(entries);
      for (const { record } of entries) {
        this.graph.set(record);
        this.stale.delete(record.path);
      }
      if (performance.now() >= next) {
        this.linksChanged();
        wait *= 2;
        next = performance.now() + wait;
      }
      await pause();
    }
    this.report({ phase: 'ready', done: files.length, total: files.length });
    if (files.length > 0) this.linksChanged();
  }

  private read(path: string): Promise<string | null> {
    return this.options.files.read(path).catch(() => null);
  }
  private extract(path: string, content: string): ReturnType<Extractor> {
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
