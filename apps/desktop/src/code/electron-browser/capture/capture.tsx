import 'design-kit/tokens/base.css';
import './capture.css';
import { createRoot } from 'react-dom/client';
import { Emitter } from '../../../base/common/event';
import { DocumentView } from '../../../editor/browser/documentView';
import type { DocumentViewHandle } from '../../../editor/browser/documentViewHandle';
import type { EditorHost } from '../../../editor/browser/editorPane';
import type { ITextModel, TextChange } from '../../../editor/common/textModel';
import { CAPTURE_PAGE, type CapturePage, type CaptureRequest } from '../../../platform/capture/common/capture';
import { workspaceFileUrl } from '../../../platform/files/common/files';

/** 고칠 수 없는 글. 찍기만 한다 */
class StillModel implements ITextModel {
  readonly onDidChange = new Emitter<TextChange>().event;
  constructor(readonly uri: string, readonly text: string) {}
  setText(): void {}
}
const nothing = async () => [];
const fileUrl = (target: string) => (/^[a-z][a-z\d+.-]*:/i.test(target) ? target : workspaceFileUrl(target));
const host: EditorHost = {
  services: (uri) => ({ language: 'ko', currentDocument: uri, searchDocuments: nothing, openDocument() {}, readDocument: async () => null, watchDocument: () => () => undefined, writeDocument: async () => undefined, saveFile: async () => '', resolveFile: fileUrl }),
  openLink() {},
  findLinks: nothing,
  saveFiles: nothing,
  fileUrl,
  rename: async () => false,
  cover: async () => '',
  copyAddress: async () => undefined,
  onFocusChange() {},
};

const root = createRoot(document.getElementById('root')!);
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
/** 높이가 몇 번 이어서 그대로면 다 그려진 것이다 */
async function settle(): Promise<void> {
  await document.fonts.ready;
  let same = 0;
  let last = -1;
  for (let count = 0; same < 6 && count < 300; count += 1) {
    await frame();
    const loading = [...document.images].some((image) => !image.complete);
    const { scrollHeight } = document.documentElement;
    same = scrollHeight === last && !loading ? same + 1 : 0;
    last = scrollHeight;
  }
}

const AROUND = 48;
const FAR = 600;
const TALLEST = 1600;
let parts: { nodeIds: string[]; top: number; bottom: number }[] = [];
let count = 0;

const page: CapturePage = {
  async show({ uri, text, nodeIds }: CaptureRequest) {
    count += 1;
    const view = await new Promise<DocumentViewHandle>((resolve) => root.render(<DocumentView key={count} model={new StillModel(uri, text)} host={host} editable={false} onView={(handle) => handle && resolve(handle)} />));
    await settle();
    const boxes = view
      .rangesOf(nodeIds.map((nodeId) => ({ kind: 'node' as const, nodeId, range: null })))
      .flatMap((range, index) => {
        const box = range?.getBoundingClientRect();
        return box && box.height > 0 ? [{ nodeId: nodeIds[index]!, top: box.top + scrollY, bottom: box.bottom + scrollY }] : [];
      })
      .sort((a, b) => a.top - b.top);
    parts = [];
    for (const { nodeId, top, bottom } of boxes) {
      const last = parts.at(-1);
      // 가까운 것은 한 장에 담는다
      if (last && top - last.bottom < FAR && bottom - last.top < TALLEST) {
        last.nodeIds.push(nodeId);
        last.bottom = Math.max(last.bottom, bottom);
      } else parts.push({ nodeIds: [nodeId], top, bottom });
    }
    const { scrollHeight } = document.documentElement;
    parts = parts.length > 0 ? parts.map((part) => ({ ...part, top: Math.max(0, part.top - AROUND), bottom: Math.min(scrollHeight, part.bottom + AROUND) })) : [{ nodeIds: [], top: 0, bottom: Math.min(scrollHeight, 900) }];
    return { parts: parts.map(({ nodeIds: own, top, bottom }) => ({ nodeIds: own, height: bottom - top })) };
  },
  async scrollTo(index) {
    const { top } = parts[index]!;
    await settle();
    scrollTo({ top, behavior: 'instant' });
    await frame();
    await frame();
    return { y: top - scrollY };
  },
};
Object.assign(globalThis, { [CAPTURE_PAGE]: page });
