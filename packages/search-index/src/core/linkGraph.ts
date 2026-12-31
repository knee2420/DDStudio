import type { CreateLinkResolver, IndexRecord, LinkKeys, LinkRewrite, OutgoingLink, PathMove } from '../contract/types';

const isInside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

/**
 * 파일 사이의 링크. 적힌 이름이 어느 파일인지는 파일이 생기고 없어질 때마다 달라지므로,
 * 이름이 바뀌면 다음에 물을 때 그 이름을 적었을 수 있는 링크를 다시 잇는다. 내용만 바뀌면 그 파일의 것만 고친다.
 */
export class LinkGraph {
  private readonly paths = new Set<string>();
  private readonly records = new Map<string, IndexRecord>();
  private readonly forward = new Map<string, OutgoingLink[]>();
  private readonly backward = new Map<string, Set<string>>();
  private resolver: ReturnType<CreateLinkResolver> | null = null;

  /** 이름 열쇠마다, 그 열쇠의 링크가 든 글 */
  private readonly byKey = new Map<string, Set<string>>();
  /** 한 번이라도 모두 이었는지. 그 뒤에는 달라진 것만 다시 잇는다 */
  private isConnected = false;
  private readonly changedKeys = new Set<string>();
  private readonly changedRecords = new Set<string>();

  constructor(
    private readonly createResolver: CreateLinkResolver,
    private readonly keys?: LinkKeys,
  ) {}

  get names(): readonly string[] {
    return [...this.paths].sort();
  }
  has(path: string): boolean {
    return this.paths.has(path);
  }
  record(path: string): IndexRecord | undefined {
    return this.records.get(path);
  }
  get all(): Iterable<IndexRecord> {
    return this.records.values();
  }

  addName(path: string): void {
    if (this.paths.has(path)) return;
    this.paths.add(path);
    this.renamed(path);
  }
  set(record: IndexRecord): void {
    this.addName(record.path);
    this.forget(record.path);
    this.records.set(record.path, record);
    for (const key of this.keysIn(record)) {
      const same = this.byKey.get(key);
      if (same) same.add(record.path);
      else this.byKey.set(key, new Set([record.path]));
    }
    if (this.resolver) this.link(record);
    else this.changedRecords.add(record.path);
  }
  delete(path: string): void {
    this.forget(path);
    this.records.delete(path);
    this.changedRecords.delete(path);
    if (this.paths.delete(path)) this.renamed(path);
  }

  resolve(target: string, from: string): string | null {
    this.connect();
    return this.resolver!.resolve(target, from);
  }
  linksOf(path: string): readonly OutgoingLink[] {
    this.connect();
    return this.forward.get(path) ?? [];
  }
  linkedFrom(path: string): readonly string[] {
    this.connect();
    return [...(this.backward.get(path) ?? [])].sort();
  }

  /** 옮긴 뒤에 다른 파일을 가리키게 될 링크만 고친다. 이름만으로 이은 링크는 폴더를 옮겨도 그대로다 */
  planMove(moves: readonly PathMove[]): LinkRewrite[] {
    this.connect();
    const moved = (path: string) => {
      const move = moves.find(({ from }) => isInside(path, from));
      return move ? move.to + path.slice(move.from.length) : path;
    };
    const names = this.names;
    const after = this.createResolver(names.map(moved).sort());
    const { keys } = this;
    // 옮긴 파일의 옛 이름과 새 이름을 적었을 수 있는 글과, 자리가 바뀐 글만 본다
    const touched = keys && new Set(names.flatMap((path) => (moved(path) === path ? [] : [keys.ofPath(path), keys.ofPath(moved(path))])));
    const docs = touched ? new Set([...[...touched].flatMap((key) => [...(this.byKey.get(key) ?? [])]), ...names.filter((path) => moved(path) !== path)]) : this.forward.keys();
    const plan: LinkRewrite[] = [];
    for (const path of docs) {
      const links = this.forward.get(path) ?? [];
      const now = moved(path);
      const replace = new Map<string, string>();
      let count = 0;
      for (const { target, path: before } of links) {
        if (before === null || after.resolve(target, now) === moved(before)) continue;
        const text = replace.get(target) ?? after.write(moved(before), now, { target, path: before, from: path });
        if (text === target) continue;
        replace.set(target, text);
        count += 1;
      }
      if (count > 0) plan.push({ path: now, replace, count });
    }
    return plan.sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  private connect(): void {
    if (this.resolver) return;
    this.resolver = this.createResolver(this.names);
    if (this.isConnected && this.keys) {
      const again = new Set([...this.changedRecords, ...[...this.changedKeys].flatMap((key) => [...(this.byKey.get(key) ?? [])])]);
      for (const path of again) {
        this.unlink(path);
        this.link(this.records.get(path)!);
      }
    } else {
      this.forward.clear();
      this.backward.clear();
      for (const record of this.records.values()) this.link(record);
      this.isConnected = true;
    }
    this.changedKeys.clear();
    this.changedRecords.clear();
  }
  private renamed(path: string): void {
    this.resolver = null;
    if (this.isConnected && this.keys) this.changedKeys.add(this.keys.ofPath(path));
  }
  private keysIn(record: IndexRecord): Set<string> {
    const { keys } = this;
    return new Set(keys ? record.links.map(({ target }) => keys.ofTarget(target)) : []);
  }
  private forget(path: string): void {
    this.unlink(path);
    const record = this.records.get(path);
    if (!record) return;
    for (const key of this.keysIn(record)) {
      const same = this.byKey.get(key);
      same?.delete(path);
      if (same?.size === 0) this.byKey.delete(key);
    }
  }
  private link(record: IndexRecord): void {
    const links = record.links.map(({ target }) => ({ target, path: this.resolver!.resolve(target, record.path) }));
    this.forward.set(record.path, links);
    for (const { path } of links) {
      // 제 안의 다른 곳을 가리키는 것은 다른 파일과의 관계가 아니다
      if (path === null || path === record.path) continue;
      const from = this.backward.get(path);
      if (from) from.add(record.path);
      else this.backward.set(path, new Set([record.path]));
    }
  }
  private unlink(path: string): void {
    for (const link of this.forward.get(path) ?? []) if (link.path !== null) this.backward.get(link.path)?.delete(path);
    this.forward.delete(path);
  }
}
