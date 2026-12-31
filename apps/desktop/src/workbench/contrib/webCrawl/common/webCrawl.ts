import { z } from 'zod';
import type { CrawlQuestion, CrawlRequest } from 'web-crawler/crawl';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';
import { WEB_CAPS } from '../../../../platform/webCrawler/common/webCrawler';

/** 여러 쪽을 모으는 일과, 그 안에서 한 쪽을 읽는 일 */
export const WEB_CRAWL = 'web.crawl';
export const WEB_PAGE = 'web.page';

export interface CrawlInput extends CrawlRequest {
  /** 허락을 함께 쓰는 일의 번호. 도구를 이은 쪽이 넣고, 에이전트가 고르지 못한다 */
  run: string | null;
  /** 사람이 입력창에서 웹을 켜 두었다. 사이트마다 다시 묻지 않는다. 로그인은 그래도 묻는다 */
  webOn: boolean;
}
/** 읽은 한 쪽. 디스크에 적는다 */
export const SavedPage = z.object({
  url: z.string(),
  title: z.string(),
  author: z.string().nullable(),
  published: z.string().nullable(),
  links: z.array(z.string()),
  signedIn: z.boolean(),
  via: z.enum(['request', 'browser', 'companion']),
  readAt: z.number(),
  /** 파일이면 base64로 적는다. 작업을 지우면 함께 지워진다 */
  content: z.union([z.object({ kind: z.literal('text'), markdown: z.string() }), z.object({ kind: z.literal('file'), name: z.string(), mime: z.string(), base64: z.string() })]),
});
export type SavedPage = z.infer<typeof SavedPage>;
export interface CrawlResult {
  /** ref는 읽은 것을 둔 항목의 번호 */
  pages: { ref: string; url: string; title: string }[];
  failed: { url: string; code: string; message: string }[];
  /** 찾았지만 한도 때문에 읽지 않은 수 */
  left: number;
}

const Sites = z.array(z.string());
/** 작업의 물음에 딸려 온 값. 이 모양이면 허락이나 로그인을 묻는 것이다 */
export const WebQuestion: z.ZodType<Exclude<CrawlQuestion, { kind: 'companion' }>> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('consent'), sites: Sites, scope: z.enum(['page', 'section', 'site']), maxPages: z.number(), moved: z.boolean() }),
  z.object({ kind: z.literal('login'), sites: Sites, url: z.string(), pages: z.number() }),
]);
export const SCOPE_LABELS = { page: '맡긴 주소만', section: '맡긴 주소의 폴더 아래', site: '사이트 전체' } as const;

/** 로그인 창을 띄우고, 사용자가 닫을 때까지 기다린다. 주소는 물음에 적힌 것만 쓴다 */
export const SignInForTask = defineRequest('workbench.web.signIn', { jobId: z.string(), itemId: z.string() }, {});
export const SignOutOfWeb = defineRequest('workbench.web.signOut', {}, {});
/** 사이트(주소)별로 허락한 권한 종류 */
export const WebGrantKind = z.enum(['read', ...WEB_CAPS]);
export type WebGrantKind = z.infer<typeof WebGrantKind>;
export const WebGrant = z.object({ kind: WebGrantKind, site: z.string(), signedIn: z.boolean() });
export type WebGrant = z.infer<typeof WebGrant>;
export const ListWebGrants = defineRequest('workbench.web.grants', {}, { grants: z.array(WebGrant) });
export const AllowWebGrant = defineRequest('workbench.web.allow', { kind: WebGrantKind, site: z.string().min(1) }, {});
export const RevokeWebGrant = defineRequest('workbench.web.revoke', { kind: WebGrantKind, site: z.string() }, {});
export const WebGrantsChanged = defineNotice('workbench.web.grants.changed', {});
