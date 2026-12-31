import type { Session } from 'electron';
import { CrawlError } from '../core/errors';
import { insideAddress, isPublicAddress, nameToCheck } from '../net/publicAddress';

export const SAFE = { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false } as const;
export const isWeb = (url: string) => /^https?:\/\//i.test(url);

/** 사람이 보는 창의 제목. 어느 사이트인지 늘 보이게 하고, 페이지가 바꾸지 못하게 한다 */
export const titleFor = (url: string) => (URL.canParse(url) ? `${new URL(url).protocol === 'https:' ? '' : '안전하지 않음 · '}${new URL(url).host}` : '');

/** 이 컴퓨터와 사내망을 가리키는 주소면 던지는 문. 이름은 그 session이 푸는 대로 본다 */
export const createOutsideGate =
  (allowInside: (url: URL) => boolean) =>
  async (web: Session, address: string): Promise<void> => {
    const url = new URL(address);
    if (allowInside(url)) return;
    const name = nameToCheck(url);
    // 프록시를 거치면 이름은 프록시가 푼다. 여기서는 풀리지 않을 수 있다
    if (name === null || (await web.resolveProxy(address)) !== 'DIRECT') return;
    const { endpoints } = await web.resolveHost(name).catch((error: unknown) => {
      throw new CrawlError('network', '사이트의 주소를 찾지 못했습니다', { temporary: true, cause: error });
    });
    if (endpoints.length === 0 || endpoints.some(({ address: found }) => !isPublicAddress(found))) throw insideAddress();
  };
