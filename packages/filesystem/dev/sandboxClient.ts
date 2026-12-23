import type { TreeNodeData } from 'design-kit/core/composite/tree';
import { createMemoryProvider, type DirEntry, type FileSystemEvent, type FileSystemListener, type FileSystemProvider } from '../src/index';

export function buildTreeFromEntries(entries: DirEntry[]): Record<string, TreeNodeData> {
  const nodes: Record<string, TreeNodeData> = {
    root: { id: 'root', label: 'workspace', children: [] },
  };

  for (const entry of entries) {
    nodes[entry.path] = {
      id: entry.path,
      label: entry.name,
      children: entry.kind === 'directory' ? [] : undefined,
    };
  }

  for (const entry of entries) {
    const idx = entry.path.lastIndexOf('/');
    const parentId = idx === -1 ? 'root' : entry.path.slice(0, idx);
    const parent = nodes[parentId];
    if (parent && parent.children && !parent.children.includes(entry.path)) {
      parent.children.push(entry.path);
    }
  }

  return nodes;
}

export function createBrowserMemorySandbox() {
  return createMemoryProvider({
    initialFiles: {
      'README.md': '# Memory Sandbox\n\n브라우저 인메모리 드라이버(MemoryProvider)로 동작 중입니다.\n',
      'docs/spec.md': '# Spec\n\nexpectedVersion 기반 저장 충돌(CONFLICT)과 Observer 이벤트를 실험할 수 있습니다.\n',
      'assets/placeholder.txt': 'binary asset placeholder',
    },
  });
}

export async function detectSandboxBridge(): Promise<boolean> {
  try {
    const res = await fetch('/api/fs/list');
    return res.ok;
  } catch {
    return false;
  }
}

export function createHttpSandboxClient(): FileSystemProvider {
  const req = async <T>(url: string, init?: RequestInit): Promise<T> => {
    const res = await fetch(url, init);
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const err = new Error(String(json.message ?? 'Sandbox request failed')) as Error & {
        code?: string;
        currentVersion?: string;
      };
      err.code = String(json.code ?? 'IO_ERROR');
      err.currentVersion = typeof json.currentVersion === 'string' ? json.currentVersion : undefined;
      throw err;
    }
    return json as T;
  };

  return {
    driverName: 'local-light',
    async listDir() {
      const data = await req<{ entries: DirEntry[] }>('/api/fs/list');
      return data.entries;
    },
    readFile(p) {
      return req(`/api/fs/read?path=${encodeURIComponent(p)}`);
    },
    async readBytes() {
      throw new Error('readBytes not exposed in HTTP sandbox');
    },
    writeFile(p, content, opts) {
      return req('/api/fs/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: p, content, ...opts }),
      });
    },
    async writeBytes() {
      throw new Error('writeBytes not exposed in HTTP sandbox');
    },
    async stat(p) {
      const f = await this.readFile(p);
      return { path: f.path, name: p.split('/').pop() ?? p, kind: 'file', size: f.size, mtimeMs: f.mtimeMs, version: f.version };
    },
    async exists(p) {
      try {
        await this.readFile(p);
        return true;
      } catch {
        return false;
      }
    },
    async mkdir() {},
    async rename(oldPath, newPath) {
      await req('/api/fs/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPath, newPath }),
      });
    },
    async copy() {},
    async moveToTrash(p) {
      await req('/api/fs/trash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: p }),
      });
    },
    async glob() {
      return [];
    },
    watch(_pattern, listener: FileSystemListener) {
      const source = new EventSource('/api/fs/events');
      source.onmessage = (ev) => {
        const events = JSON.parse(ev.data) as FileSystemEvent[];
        listener(events);
      };
      return () => source.close();
    },
    async dispose() {},
  };
}
