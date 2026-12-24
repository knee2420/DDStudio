export interface FileText {
  content: string;
  version: string;
}

export interface FileChange {
  path: string;
  oldPath?: string;
}

/** 서버가 돌려준 실패. code는 filesystem의 것과 같다 */
export class FileProblem extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function call<T>(name: string, input: Record<string, string> = {}): Promise<T> {
  const response = await fetch(`/api/${name}`, { method: 'POST', headers: { 'x-toolbox': '1' }, body: JSON.stringify(input) });
  const body = (await response.json()) as T & { code: string; message: string };
  if (!response.ok) throw new FileProblem(body.code, body.message);
  return body;
}

const listeners = new Set<(events: readonly FileChange[]) => void>();
let source: EventSource | null = null;

/** 서버의 폴더. navigator의 FilePort에도 그대로 들어간다 */
export const files = {
  listDir: (path = '') => call<{ path: string; name: string; kind: 'file' | 'directory' }[]>('list', { path }),
  readFile: (path: string) => call<FileText>('read', { path }),
  /** 읽을 때 받은 version을 넘긴다. 새 파일이면 null이고, 이미 있으면 실패한다 */
  writeFile: (path: string, content: string, version: string | null) => call<{ version?: string }>('write', { path, content, version: version ?? '' }),
  mkdir: (path: string) => call<null>('mkdir', { path }),
  rename: async (from: string, to: string) => void (await call('rename', { from, to })),
  copy: (from: string, to: string) => call<null>('copy', { from, to }),
  trash: (path: string) => call<null>('trash', { path }),
  /** 지금 보고 있는 폴더의 전체 경로 */
  folder: () => call<string>('folder'),
  /** 윈도우의 폴더 고르기 창을 띄운다. 그만두면 null */
  pickFolder: () => call<string | null>('pickFolder'),
  /** 볼 폴더를 바꾼다. 열린 화면은 모두 새로 고쳐진다 */
  useFolder: (folder: string) => call<null>('useFolder', { folder }),
  specNames: () => call<string[]>('names'),
  watch(_pattern: null, listener: (events: readonly FileChange[]) => void) {
    if (!source) {
      source = new EventSource('/api/events');
      source.onmessage = (event) => {
        const events = JSON.parse(event.data as string) as FileChange[];
        for (const one of [...listeners]) one(events);
      };
      source.addEventListener('folder', () => location.reload());
    }
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

export type Files = typeof files;
