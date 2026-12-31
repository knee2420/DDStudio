import type { DiffTools, DocumentHistory, DocumentStorage, DocumentVersion, FileContent } from '../contract/types';
import { normalizePath } from '../lib/paths';
import { metaOf } from './checkpoints';

export interface SaveDocumentOptions {
  /** 비우면 `버전 3`처럼 차례로 붙인다 */
  label?: string;
}
export interface SavedDocument {
  version: DocumentVersion;
  /** created: 새로 남김, named: 이미 남은 같은 모습에 이름을 붙임, same: 마지막과 같아 그대로 둠 */
  outcome: 'created' | 'named' | 'same';
}

export interface DocumentVersions {
  /** 오래된 순서 */
  list(path: string): Promise<readonly DocumentVersion[]>;
  save(path: string, content: FileContent, options?: SaveDocumentOptions): Promise<SavedDocument>;
  read(path: string, versionId: string): Promise<FileContent>;
  rename(path: string, versionId: string, label: string): Promise<DocumentVersion>;
  /** 문서나 폴더를 옮기거나 이름을 바꾼 뒤에 부른다. 이력이 따라간다 */
  move(from: string, to: string): Promise<void>;
}

export function createDocumentVersions(storage: DocumentStorage, tools: DiffTools): DocumentVersions {
  let loading: Promise<Map<string, DocumentHistory>> | null = null;
  const load = () => {
    loading ??= storage.list().then((all) => new Map(all.map((history) => [history.id, history])));
    // 읽지 못했으면 다음에 다시 읽는다
    loading.catch(() => (loading = null));
    return loading;
  };
  // 남기는 일과 옮기는 일이 겹치면 서로를 덮을 수 있어 차례로 한다
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  };

  const at = async (path: string) => {
    const wanted = normalizePath(path);
    return [...(await load()).values()].find((history) => history.path === wanted);
  };
  const versionOf = async (path: string, versionId: string) => {
    const history = await at(path);
    const version = history?.versions.find(({ id }) => id === versionId);
    if (!history || !version) throw new Error(`없는 버전입니다: ${path} ${versionId}`);
    return { history, version };
  };
  /** 디스크에 다 쓴 뒤에만 들고 있는 것을 바꾼다 */
  const keep = async (history: DocumentHistory) => {
    await storage.save(history);
    (await load()).set(history.id, history);
  };
  const replace = async (history: DocumentHistory, version: DocumentVersion) => {
    await keep({ ...history, versions: history.versions.map((old) => (old.id === version.id ? version : old)) });
    return version;
  };

  return {
    list: (path) => inTurn(async () => (await at(path))?.versions ?? []),

    save: (given, content, { label = '' } = {}) =>
      inTurn(async (): Promise<SavedDocument> => {
        const path = normalizePath(given);
        const history = await at(path);
        const versions = history?.versions ?? [];
        const last = versions.at(-1);
        const meta = metaOf(path, content, tools);
        const name = label || `버전 ${versions.length + 1}`;
        if (history && last && last.hash === meta.hash) {
          return label !== '' && label !== last.label ? { version: await replace(history, { ...last, label }), outcome: 'named' } : { version: last, outcome: 'same' };
        }

        if (!(await storage.hasContent(meta.hash))) await storage.writeContent(meta.hash, typeof content === 'string' ? new TextEncoder().encode(content) : content);
        const createdAt = Date.now();
        const next = Math.max(0, ...versions.map(({ id }) => Number(id.slice(1)))) + 1;
        const version: DocumentVersion = { id: `v${next}`, label: name, createdAt, ...meta };
        await keep({ id: history?.id ?? `doc-${tools.hash(`${path}\n${createdAt}\n${(await load()).size}`).slice(0, 20)}`, path, versions: [...versions, version] });
        return { version, outcome: 'created' };
      }),

    read: (path, versionId) =>
      inTurn(async () => {
        const { version } = await versionOf(path, versionId);
        const bytes = await storage.readContent(version.hash);
        if (!bytes) throw new Error(`저장된 내용이 없습니다: ${path} ${versionId}`);
        if (tools.hash(bytes) !== version.hash) throw new Error(`저장된 내용이 손상되었습니다: ${path} ${versionId}`);
        return version.kind === 'text' ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) : bytes;
      }),

    rename: (path, versionId, label) =>
      inTurn(async () => {
        const { history, version } = await versionOf(path, versionId);
        return replace(history, { ...version, label });
      }),

    move: (given, target) =>
      inTurn(async () => {
        const [from, to] = [normalizePath(given), normalizePath(target)];
        if (from === to) return;
        const all = [...(await load()).values()];
        const moving = all.filter(({ path }) => path === from || path?.startsWith(`${from}/`));
        const isMoving = new Set(moving.map(({ id }) => id));
        for (const history of moving) {
          const path = to + history.path!.slice(from.length);
          // 그 자리에 있던 문서는 이미 없다. 이력이 섞이지 않게 자리만 내준다
          const old = all.find((other) => other.path === path && !isMoving.has(other.id));
          if (old) await keep({ ...old, path: null });
          await keep({ ...history, path });
        }
      }),
  };
}

export function createMemoryDocumentStorage(): DocumentStorage {
  const histories = new Map<string, DocumentHistory>();
  const contents = new Map<string, Uint8Array>();
  return {
    list: async () => [...histories.values()],
    save: async (history) => void histories.set(history.id, history),
    hasContent: async (hash) => contents.has(hash),
    readContent: async (hash) => contents.get(hash) ?? null,
    writeContent: async (hash, bytes) => void contents.set(hash, bytes),
  };
}
