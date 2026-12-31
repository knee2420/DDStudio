import { CrawlError } from './errors';
import type { CrawlScope } from './types';

const TRACKING = /^(utm_\w+|fbclid|gclid|dclid|msclkid|yclid|mc_[ce]id|igshid|_ga)$/i;

/** 같은 페이지를 가리키는 주소를 하나로 맞춘다. 웹 주소가 아니면 던진다 */
export function cleanUrl(text: string, base?: string): string {
  const url = URL.parse(text.trim(), base);
  if (!url) throw new CrawlError('bad_address', `주소가 아닙니다: ${text}`);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new CrawlError('bad_address', '웹 주소만 읽을 수 있습니다');
  if (url.username || url.password) throw new CrawlError('bad_address', '아이디나 비밀번호가 든 주소는 읽지 않습니다');
  // #/로 시작하면 스크립트가 다른 화면을 그리는 주소다
  if (!/^#!?\//.test(url.hash)) url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  return url.href;
}

/** 허락과 속도를 재는 단위 */
export const siteOf = (url: string) => new URL(url).host.replace(/^www\./, '');

const SIGN_IN_HOST = /^(accounts?|login|signin|sso|auth)\./i;
const SIGN_IN_PATH = /\/(log-?in|sign-?in|sso|oauth2?|authorize|nidlogin\.\w+)(\/|\.\w+|$)/i;
export function looksLikeSignIn(address: string): boolean {
  const { hostname, pathname } = new URL(address);
  return SIGN_IN_HOST.test(hostname) || SIGN_IN_PATH.test(pathname);
}

const NOT_PAGES = /\.(png|jpe?g|gif|webp|avif|svg|ico|css|m?js|json|woff2?|ttf|mp[34]|webm|mov|avi|wav|zip|gz|7z|rar|exe|msi|dmg|apk|iso)$/i;
/** 누르기만 해도 무언가 바뀌는 주소. 내 계정으로 읽을 때 특히 위험하다 */
export const CHANGES_SOMETHING = /[/=&?]((log|sign)[-_]?(out|off)|delete|remove|unsubscribe|withdraw|(add[-_]to[-_])?cart|checkout|purchase|buy|like|vote)(?=$|[/=&?.])/i;

/** 페이지에서 찾은 주소를 따라가도 되는지. 사용자가 직접 준 주소에는 쓰지 않는다 */
export function shouldFollow(address: string, seeds: readonly string[], scope: CrawlScope): boolean {
  if (scope === 'page') return false;
  const { pathname, search } = new URL(address);
  if (NOT_PAGES.test(pathname) || CHANGES_SOMETHING.test(pathname + search) || looksLikeSignIn(address)) return false;
  return seeds.some((seed) => siteOf(seed) === siteOf(address) && (scope === 'site' || pathname.startsWith(folderOf(seed))));
}
const folderOf = (address: string) => {
  const { pathname } = new URL(address);
  return pathname.slice(0, pathname.lastIndexOf('/') + 1);
};
