import { expect, it, vi } from 'vitest';
import { createOutputTail } from '../src/core/outputTail';

it('조각난 출력을 줄로 잇고, 줄바꿈 없이 끝난 글도 남긴다', () => {
  const onLine = vi.fn();
  const tail = createOutputTail(onLine);
  tail.push('stdout', '첫 줄\n둘째');
  tail.push('stderr', '에러\r\n');
  tail.push('stdout', ' 줄');
  expect(tail.text()).toBe('첫 줄\n에러');
  tail.flush();
  expect(tail.text()).toBe('첫 줄\n에러\n둘째 줄');
  expect(onLine).toHaveBeenCalledTimes(3);
});

it('많이 찍어도 마지막 200줄만 기억한다', () => {
  const tail = createOutputTail();
  tail.push('stdout', Array.from({ length: 5_000 }, (_, i) => `${i}\n`).join(''));
  expect(tail.lines()).toHaveLength(200);
  expect(tail.text(1)).toBe('4999');
});
