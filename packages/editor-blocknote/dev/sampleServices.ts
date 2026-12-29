import type { EditorServices } from '../src/index';

/** 문서 사이트와 화면 테스트에서 쓰는 앱 흉내. 문서와 파일을 메모리에만 둔다 */
export interface SampleServices extends EditorServices {
  /** 문서 이름 → Markdown */
  documents: Map<string, string>;
  /** 문서 열기, 태그 누르기처럼 앱에 부탁한 일 */
  calls: string[];
}

const DOCUMENTS: [string, string][] = [
  ['여행 계획', '# 여행 계획\n\n## 준비물\n\n- 여권\n- 충전기\n\n## 일정\n\n:::syncedSource {#plan}\n\n첫날은 쉬고 둘째 날에 움직인다.\n\n:::\n'],
  ['회의록', '# 회의록\n\n## 결정\n\n편집기는 Markdown으로 저장한다.\n\n## 다음 할 일\n\n- [ ] 문서 정리\n'],
  ['인물 소개', '# 인물 소개\n\n주인공은 말이 적다.\n'],
];
const TAGS = ['여행', '여행/일본', '회의', '아이디어'];
const MENTIONS = [
  { id: 'hong', label: '홍길동' },
  { id: 'kim', label: '김하늘' },
  { id: 'research', label: '조사 에이전트', detail: '에이전트' },
];

export function sampleServices(options: Partial<EditorServices> = {}): SampleServices {
  const documents = new Map(DOCUMENTS);
  const files = new Map<string, string>();
  const watchers = new Map<string, Set<() => void>>();
  const calls: string[] = [];

  return {
    documents,
    calls,
    currentDocument: '지금 문서',
    searchDocuments: async (query) =>
      [...documents.keys()].filter((name) => name.includes(query)).map((target) => ({ target, detail: '문서' })),
    openDocument: ({ target, heading, block }) => void calls.push(`문서 열기: ${target}${heading ? `#${heading}` : ''}${block ? ` (${block})` : ''}`),
    openLink: (href) => void calls.push(`링크 열기: ${href}`),
    readDocument: async (target) => documents.get(target) ?? null,
    writeDocument: async (target, markdown) => {
      documents.set(target, markdown);
      watchers.get(target)?.forEach((notify) => notify());
    },
    findSyncedPlaces: async ({ target, block }) => {
      const place = (name: string) => ({ target: name, name, isCurrent: name === '지금 문서' });
      const holders = [...documents].filter(([, text]) => text.includes(`:::syncedBlock {target="${target}" block="${block}"}`));
      return { original: place(target), copies: holders.map(([name]) => place(name)) };
    },
    createDocument: async (name, markdown) => {
      const target = name || '새 문서';
      documents.set(target, markdown);
      return target;
    },
    watchDocument: (target, onChange) => {
      const set = watchers.get(target) ?? new Set();
      watchers.set(target, set.add(onChange));
      return () => void set.delete(onChange);
    },
    searchTags: async (query) => TAGS.filter((tag) => tag.includes(query)),
    openTag: (tag) => void calls.push(`태그 열기: ${tag}`),
    searchMentions: async (query) => MENTIONS.filter(({ label }) => label.includes(query)),
    saveFile: async (file) => {
      const path = `files/${file.name}`;
      files.set(path, URL.createObjectURL(file));
      return path;
    },
    resolveFile: (path) => files.get(path) ?? sampleFile(path),
    readBookmark: async (url) => ({ title: `${new URL(url).hostname}의 제목`, description: '웹 페이지에서 읽은 설명입니다.' }),
    ...options,
  };
}

const made = new Map<string, string>();

/** 예제 문서에 적힌 파일을 그 자리에서 만든다 */
function sampleFile(path: string): string {
  if (/^(https?|blob|data):/.test(path)) return path;
  const kind = /\.(\w+)$/.exec(path)?.[1] ?? '';
  const make = { png: samplePicture, pdf: samplePdf, wav: sampleSound }[kind];
  if (!make) return path;
  if (!made.has(kind)) made.set(kind, make());
  return made.get(kind)!;
}

const samplePicture = () =>
  `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="#dbeafe"/><circle cx="370" cy="70" r="34" fill="#fbbf24"/><path d="M0 270 150 110l90 90 70-60 170 130z" fill="#2563eb"/></svg>',
  )}`;

function samplePdf(): string {
  const text = 'BT /F1 28 Tf 60 700 Td (DDStudio sample PDF) Tj ET';
  const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${text.length}>>stream
${text}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>`;
  return URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
}

/** 1초짜리 라 음 (WAV) */
function sampleSound(): string {
  const rate = 8000;
  const view = new DataView(new ArrayBuffer(44 + rate));
  const text = (at: number, value: string) => [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + rate, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, rate, true);
  for (let i = 0; i < rate; i += 1) view.setUint8(44 + i, 128 + 60 * Math.sin((i / rate) * 440 * 2 * Math.PI));
  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
}
