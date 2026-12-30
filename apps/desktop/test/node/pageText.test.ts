import { expect, it } from 'vitest';
import { restOfPage } from '../../src/workbench/contrib/sources/common/pageText';

const intro = '이번 기획전은 겨울옷을 모았습니다. 따뜻한 옷을 골라 보세요.';
it('본문이 빠뜨린 목록을 값까지 채운다. 짧은 값이 본문의 다른 수에 들어 있어도 버리지 않는다', () => {
  const rest = restOfPage(`# 기획전\n\n${intro} 모두 13000개.`, `기획전\n${intro} 모두 13000개.\n겨울 롱패딩 모델 하나 둘\n3000\n겨울 롱패딩 모델 셋 넷\n1300`);
  expect(rest).toEqual(['겨울 롱패딩 모델 하나 둘\n3000\n겨울 롱패딩 모델 셋 넷\n1300']);
});
it('이미 담은 글은 꾸민 표시와 링크가 달라도 되풀이하지 않는다', () => {
  expect(restOfPage(`**${intro}** [자세한 안내를 여기서 봅니다](https://a.test/b)\n\n- 끝`, `${intro}\n자세한 안내를 여기서 봅니다\n끝`)).toEqual([]);
});
it('읽지 못한 곳의 안내가 남는다', () => {
  expect(restOfPage(intro, `${intro}\n\n(글로 읽지 못한 곳: 그림으로 그린 칸 1개)`)).toEqual(['(글로 읽지 못한 곳: 그림으로 그린 칸 1개)']);
});
