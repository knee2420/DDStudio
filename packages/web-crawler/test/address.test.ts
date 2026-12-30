import { describe, expect, it } from 'vitest';
import { cleanUrl } from '../src/index';
import { isPublicAddress, nameToCheck } from '../src/net/publicAddress';

describe('닿으면 안 되는 주소', () => {
  it('내 컴퓨터와 회사 안쪽은 밖이 아니다', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '192.168.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '2002:7f00:1::', '0.0.0.0']) expect([address, isPublicAddress(address)]).toEqual([address, false]);
    for (const address of ['1.1.1.1', '2606:4700::1111']) expect([address, isPublicAddress(address)]).toEqual([address, true]);
  });
  it('주소를 숫자로 바꿔 적어도 막는다', () => {
    for (const url of ['http://127.0.0.1/', 'http://[::1]/', 'http://2130706433/']) expect(() => nameToCheck(new URL(url)), url).toThrow();
  });
  it('웹 주소가 아니거나 비밀번호가 든 것은 받지 않는다', () => {
    for (const url of ['file:///c:/x', 'http://a:b@example.com/', '아님']) expect(() => cleanUrl(url), url).toThrow();
  });
});
