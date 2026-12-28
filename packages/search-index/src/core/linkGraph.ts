import type { CreateLinkResolver, IndexRecord, LinkRewrite, OutgoingLink, PathMove } from '../contract/types';

const isInside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

/**
 * 파일 사이의 링크. 적힌 이름이 어느 파일인지는 파일이 생기고 없어질 때마다 달라지므로,
 * 이름이 바뀌면 다음에 물을 때 모두 다시 잇는다. 내용만 바뀌면 그 파일의 것만 고친다.
 */
export class LinkGraph {
  private readonly paths = new Set<string>();
  private readonly records = new Map<string, IndexRecord>();
  private readonly forward = new Map<string, OutgoingLink[]>();
  private readonly backward = new Map<string, Set<string>>();
  private resolver: ReturnType<CreateLinkResolver> | null = null;

  constructor(private readonly createResolver: CreateLinkResolver) {}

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
    this.resolver = null;
  }
  set(record: IndexRecord): void {
    this.addName(record.path);
    this.unlink(record.path);
    this.records.set(record.path, record);
    if (this.resolver) this.link(record);
  }
  delete(path: string): void {
    this.unlink(path);
    this.records.delete(path);
    if (this.paths.delete(path)) this.resolver = null;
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
    const after = this.createResolver(this.names.map(moved).sort());
    const plan: LinkRewrite[] = [];
    for (const [path, links] of this.forward) {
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
    this.forward.clear();
    this.backward.clear();
    for (const record of this.records.values()) this.link(record);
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
