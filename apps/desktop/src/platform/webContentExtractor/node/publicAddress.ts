import { lookup } from 'node:dns/promises';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { AppError } from '../../ipc/common/appError';

/** 밖에서는 닿지 않는 주소들. 웹 페이지가 이쪽을 엿보게 시킬 수 없도록 막는다 */
const inside = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) inside.addSubnet(address, prefix, 'ipv4');
const outside = new BlockList();
// IPv6은 밖에서 쓰기로 정해진 범위만 받는다. 그 안에서 IPv4를 감싼 것(6to4, Teredo)은 뺀다
outside.addSubnet('2000::', 3, 'ipv6');
const wrapped = new BlockList();
wrapped.addSubnet('2002::', 16, 'ipv6');
wrapped.addSubnet('2001::', 32, 'ipv6');
wrapped.addSubnet('2001:db8::', 32, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !inside.check(address, 'ipv4');
  return family === 6 && outside.check(address, 'ipv6') && !wrapped.check(address, 'ipv6');
}

export function requireWebUrl(text: string): URL {
  let url: URL;
  try {
    url = new URL(text);
  } catch (error) {
    throw new AppError('invalid', `주소가 아닙니다: ${text}`, { cause: error });
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new AppError('denied', '웹 주소만 열 수 있습니다');
  if (url.username || url.password) throw new AppError('denied', '아이디나 비밀번호가 든 주소는 열지 않습니다');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublicAddress(host)) throw new AppError('denied', '내 컴퓨터나 회사 안쪽의 주소는 열지 않습니다');
  return url;
}

/** 이름을 주소로 바꾼 뒤에 확인하고, 확인한 바로 그 주소로 잇는다. 확인한 뒤에 주소가 바뀌는 속임수를 막는다 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { all: true, family: options.family === 4 || options.family === 6 ? options.family : 0 }).then(
    (found) => {
      const blocked = found.length === 0 || found.some(({ address }) => !isPublicAddress(address));
      if (blocked) callback(new AppError('denied', '내 컴퓨터나 회사 안쪽의 주소는 열지 않습니다') as NodeJS.ErrnoException, '', 4);
      else if (options.all) callback(null, found);
      else callback(null, found[0]!.address, found[0]!.family);
    },
    (error: NodeJS.ErrnoException) => callback(error, '', 4),
  );
};
