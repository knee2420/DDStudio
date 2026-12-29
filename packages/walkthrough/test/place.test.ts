import { expect, it } from 'vitest';
import { placeCard } from '../src/core/place';

const card = { width: 300, height: 150 };
const view = { width: 1000, height: 700 };
it('아래, 위, 오른쪽, 왼쪽 차례로 두고 화면 안에 머문다', () => {
  expect(placeCard({ left: 100, top: 50, width: 80, height: 30 }, card, view)).toEqual({ left: 100, top: 92 });
  expect(placeCard({ left: 950, top: 650, width: 40, height: 30 }, card, view)).toEqual({ left: 688, top: 488 });
  expect(placeCard({ left: 0, top: 0, width: 240, height: 700 }, card, view)).toEqual({ left: 252, top: 12 });
  expect(placeCard({ left: 700, top: 0, width: 300, height: 700 }, card, view)).toEqual({ left: 388, top: 12 });
  expect(placeCard(null, card, view)).toEqual({ left: 350, top: 275 });
});
