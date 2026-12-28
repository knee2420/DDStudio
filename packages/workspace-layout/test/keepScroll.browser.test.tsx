import { afterEach, beforeEach, expect, it } from 'vitest';
import { keepScroll } from '../src/browser/keepScroll';

let host: HTMLElement;
let panel: HTMLElement;
let scroller: HTMLElement;
let stop: () => void;
const settle = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

beforeEach(() => {
  document.body.innerHTML = '<div><section><div style="height:100px;width:100px;overflow:auto"><div style="height:2000px;width:900px"></div></div></section></div>';
  host = document.body.firstElementChild as HTMLElement;
  panel = host.firstElementChild as HTMLElement;
  scroller = panel.firstElementChild as HTMLElement;
  stop = keepScroll(host);
});
afterEach(() => stop());

it('떼었다 붙이면 보던 자리로 돌아오고, 그 사실이 scroll로 알려진다', async () => {
  scroller.scrollTo(30, 700);
  await settle();
  panel.remove();
  await settle();
  let told = 0;
  scroller.addEventListener('scroll', () => (told = scroller.scrollTop));
  host.append(panel);
  await settle();
  expect([scroller.scrollLeft, scroller.scrollTop, told]).toEqual([30, 700, 700]);
});

it('다른 칸으로 곧바로 옮겨도 자리를 지킨다', async () => {
  scroller.scrollTop = 700;
  await settle();
  const other = host.appendChild(document.createElement('section'));
  other.append(panel);
  await settle();
  expect(scroller.scrollTop).toBe(700);
});

it('붙이면서 다른 자리로 보냈으면 그 자리를 따른다', async () => {
  scroller.scrollTop = 700;
  await settle();
  panel.remove();
  await settle();
  host.append(panel);
  scroller.scrollTop = 200;
  await settle();
  expect(scroller.scrollTop).toBe(200);
});

it('맨 위로 올려 둔 것은 맨 위에 있다', async () => {
  scroller.scrollTop = 700;
  await settle();
  scroller.scrollTop = 0;
  await settle();
  panel.remove();
  await settle();
  host.append(panel);
  await settle();
  expect(scroller.scrollTop).toBe(0);
});
