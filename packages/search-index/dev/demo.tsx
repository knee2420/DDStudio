import { useSyncExternalStore } from 'react';
import { nameResolver, createFolder, indexOf } from './fixture';
import { markdownExtractor, rewriteLinks, type Backlinks, type SearchIndex, type TextResult } from '../src';

const FILES = { '계획.md': '# 올해\n봄계획을 세웠다. 자세한 것은 [[회의록#결정|지난 회의]]에.\n', '회의록.md': '# 결정\n예산은 그대로 둔다.\n', '일/할 일.md': '# 이번 주\n- [[회의록]] 정리하기\n- [[계획]] 다듬기\n' };

/** 메모리의 폴더 하나를 색인한다. 디스크도 DB도 쓰지 않는다 */
export class Demo {
  readonly folder = createFolder(FILES);
  readonly index: SearchIndex = indexOf(this.folder);
  query = '계획';
  picked = '회의록.md';
  found: TextResult['groups'] = [];
  back: Backlinks[] = [];
  read = 0;
  private version = 0;
  private readonly listeners = new Set<() => void>();
  readonly ready = this.index.open().then(() => this.look());

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getVersion = () => this.version;

  async look(change: { query?: string; picked?: string } = {}): Promise<void> {
    Object.assign(this, change);
    this.back = await this.index.backlinks(this.picked);
    this.folder.reads.length = 0;
    this.found = (await this.index.search({ text: this.query, matchCase: false, limit: 100 })).groups;
    this.read = this.folder.reads.length;
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
  async write(path: string, content: string): Promise<void> {
    this.folder.write(path, content);
    await this.index.refresh([path]);
    await this.look();
  }
  /** 옮기고, 그것을 이은 글까지 고친다 */
  async rename(from: string, to: string): Promise<void> {
    if (nameResolver([...this.folder.files.keys()]).resolve(from, '') !== from) return;
    const plan = await this.index.planMove([{ from, to }]);
    const { content } = this.folder.files.get(from)!;
    this.folder.files.delete(from);
    this.folder.write(to, content);
    for (const { path, replace } of plan) this.folder.write(path, rewriteLinks(this.folder.files.get(path)!.content, markdownExtractor, replace).text);
    await this.index.refresh();
    await this.look({ picked: to });
  }
}

export function DemoView({ demo }: { demo: Demo }) {
  useSyncExternalStore(demo.subscribe, demo.getVersion);
  return (
    <div className="si-demo">
      <div>
        {[...demo.folder.files].map(([path, { content }]) => (
          <label key={path}>
            <button type="button" onClick={() => void demo.look({ picked: path })}>{path}</button>
            <textarea aria-label={path} value={content} onChange={(event) => void demo.write(path, event.currentTarget.value)} />
          </label>
        ))}
      </div>
      <div>
        <label>찾을 말 <input value={demo.query} onChange={(event) => void demo.look({ query: event.currentTarget.value })} /></label>
        <p>파일 {demo.folder.files.size}개 가운데 <strong data-testid="read">{demo.read}</strong>개만 읽음</p>
        <ul data-testid="found">{demo.found.map(({ path, matches }) => <li key={path}>{path} : {matches.map((match) => `${match.line}줄 ${match.text}`).join(' / ')}</li>)}</ul>
        <p>「{demo.picked}」을 이은 글</p>
        <ul data-testid="back">{demo.back.map(({ path, places }) => <li key={path}>{path} : {places.map((place) => `${place.heading ?? ''} › ${place.text}`).join(' / ')}</li>)}</ul>
      </div>
    </div>
  );
}
