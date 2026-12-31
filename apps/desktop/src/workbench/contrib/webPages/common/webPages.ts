import { ImageId, TaskId } from 'contracts';
import { z } from 'zod';
import { Bytes, defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';

/** 숨은 창에 열어 둔 페이지. 그 뒤의 도구는 pageId로 이것을 가리킨다 */
export const WebPage = z.object({
  pageId: z.string(),
  url: z.string(),
  title: z.string(),
  status: z.number(),
  width: z.number(),
  /** 페이지 전체의 높이 */
  height: z.number(),
});
export type WebPage = z.infer<typeof WebPage>;

/** 페이지의 맨 위에서 top만큼 내려간 자리의 모습 */
export const WebShot = z.object({ imageId: ImageId, top: z.number(), width: z.number(), height: z.number() });
export type WebShot = z.infer<typeof WebShot>;

const uses = z.array(z.object({ value: z.string(), share: z.number() }));
export const WebLook = z.object({
  page: WebPage,
  description: z.string(),
  language: z.string(),
  headings: z.array(z.object({ level: z.number(), text: z.string() })),
  sections: z.array(z.object({ kind: z.string(), heading: z.string(), selector: z.string(), layout: z.string(), top: z.number(), left: z.number(), width: z.number(), height: z.number() })),
  parts: z.array(z.object({ name: z.string(), count: z.number(), selector: z.string(), sample: z.string(), width: z.number(), height: z.number(), style: z.string() })),
  controls: z.array(z.object({ role: z.string(), name: z.string(), selector: z.string(), href: z.string().nullable() })),
  textColors: uses,
  backgrounds: uses,
  borders: uses,
  fonts: uses,
  spacing: uses,
  radii: uses,
  shadows: uses,
  variables: z.array(z.object({ name: z.string(), value: z.string() })),
  breakpoints: z.array(z.string()),
  counts: z.object({ elements: z.number(), links: z.number(), controls: z.number(), images: z.number(), frames: z.number() }),
  cut: z.boolean(),
});

/** 지켜보는 사람에게 보일 페이지. 창이 막 생겼으면 제목과 주소가 비어 있다 */
export const WatchedPage = z.object({ pageId: z.string(), url: z.string(), title: z.string(), signedIn: z.boolean(), held: z.boolean() });
export type WatchedPage = z.infer<typeof WatchedPage>;
/** 지금 화면 한 장. 보내고 나면 어디에도 남기지 않는다 */
export const WatchFrame = z.object({
  pageId: z.string(),
  /** jpeg. 지금 찍을 수 없으면 null */
  image: Bytes.nullable(),
  width: z.number(),
  height: z.number(),
  touch: z.object({ kind: z.enum(['click', 'hover', 'type', 'select', 'press']), name: z.string(), waiting: z.boolean(), at: z.object({ x: z.number(), y: z.number() }).nullable() }).nullable(),
});
export type WatchFrame = z.infer<typeof WatchFrame>;
/** 숨은 창을 옆에서 본다. pageId를 비우면 지금 일하는 페이지. imageWidth가 0이면 목록만 */
export const WatchWebPages = defineRequest('workbench.webPages.watch', { taskId: TaskId, pageId: z.string().nullable(), imageWidth: z.number().int().min(0).max(1_600) }, { pages: z.array(WatchedPage), frame: WatchFrame.nullable() });
/** 그 일이 연 페이지가 늘거나 줄었다 */
export const WebPagesChanged = defineNotice('workbench.webPages.changed', { taskId: TaskId, count: z.number() });

/** 사람이 적은 글에 이 서버가 있는지. `localhost:3000`을 적었으면 다른 포트는 아니다 */
export function mentionsHost(text: string, host: string): boolean {
  const escaped = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w.@-])${escaped}(?![\\w-]|:\\d|\\.\\w)`, 'i').test(text);
}
