import { openBook } from 'dev-book/testing';
import { beforeEach, expect, it, onTestFinished } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

// 스토리북 시험은 이벤트를 흉내 낸다. 여기서는 브라우저가 진짜로 만드는 키보드·마우스 입력으로 확인한다
const open = (slug: string) => onTestFinished(openBook(App, slug));
const file = page.getByTestId('file');
const texts = () => Array.from(document.querySelectorAll('.dd-outline-text'), (el) => el.textContent);
const bullet = (name: string) => page.getByLabelText('불릿 글자').getByText(name, { exact: true });
const row = (id: string) => document.querySelector<HTMLElement>(`[data-row-id="${id}"]`)!;

beforeEach(async () => {
  await userEvent.unhover(document.body);
});

it('눌러서 쓰고, 나누고, 들여쓰고, 되돌린다', async () => {
  open('feature-writing');
  await bullet('빵').click();
  await userEvent.keyboard('{End} 두 개{Enter}버터{Tab}');
  await expect.poll(texts).toEqual(['채소', '당근', '양파', '우유', '빵 두 개', '버터']);
  await expect.element(file).toMatchTextContent(/"text": "빵 두 개",\s*"children": \[\s*\{[^}]*"text": "버터"/);
  // 들여쓴 뒤에도 초점이 남아 바로 이어 쓸 수 있다
  await userEvent.keyboard(' 큰 것');
  await expect.poll(() => texts().at(-1)).toBe('버터 큰 것');
  await userEvent.keyboard('{Control>}zzzzz{/Control}');
  await expect.poll(texts).toEqual(['채소', '당근', '양파', '우유', '빵']);
});

it('Shift+Tab은 화면의 다른 단추로 초점을 옮기지 않는다', async () => {
  open('feature-writing');
  await bullet('당근').click();
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement?.textContent).toBe('당근');
});

it('글자 모양이 있는 줄을 누르면 그 자리부터 고친다', async () => {
  open('feature-links');
  await page.getByText('기울임', { exact: true }).click({ position: { x: 1, y: 8 } });
  await userEvent.keyboard('X');
  await expect.element(file).toMatchTextContent(/\*X기울임\*/);
});

it('마우스로 끌어 고르고 메뉴를 열어도 선택이 풀리지 않는다', async () => {
  open('feature-selection');
  await userEvent.dragAndDrop(bullet('결정'), bullet('참고'));
  const selected = () => document.querySelectorAll('.dd-outline-row[data-selected]').length;
  await expect.poll(selected).toBe(2);
  row('결정').querySelector<HTMLElement>('.dd-outline-dot')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 300 }));
  await page.getByRole('menuitem', { name: '복제' }).click();
  await expect.poll(texts).toEqual(['안건', '예산', '일정', '결정', '결정', '참고', '참고']);
  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.poll(() => texts().length).toBe(5);
});

it('메뉴를 닫으면 쓰던 자리로 돌아온다', async () => {
  open('feature-writing');
  await bullet('우유').click();
  await page.getByRole('button', { name: '불릿 메뉴' }).nth(3).click();
  await expect.element(page.getByRole('menuitem', { name: '복제' })).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.poll(() => document.activeElement?.textContent).toBe('우유');
});

it('메뉴에서 노트를 추가하면 바로 쓸 수 있다', async () => {
  open('feature-writing');
  await page.getByRole('button', { name: '불릿 메뉴' }).nth(3).click();
  await page.getByRole('menuitem', { name: /노트 추가/ }).click();
  await expect.poll(() => document.activeElement?.className).toBe('dd-outline-note');
  await userEvent.keyboard('두 팩');
  await expect.element(file).toMatchTextContent(/"note": "두 팩"/);
});

it('제목은 다 쓰고 나갈 때 한 번 바뀐다', async () => {
  open('feature-writing');
  await page.getByLabelText('제목').fill('주말 장보기');
  await expect.element(file).toMatchTextContent(/"title": "장보기"/);
  await userEvent.keyboard('{Enter}');
  await expect.element(file).toMatchTextContent(/"title": "주말 장보기"/);
});

it('안으로 들어갔다 나오면 들어갔던 불릿이 보인다', async () => {
  open('feature-large');
  await expect.poll(() => document.querySelector('.dd-outline-scroll')).not.toBeNull();
  const scroller = document.querySelector('.dd-outline-scroll')!;
  const isVisible = (el: Element | null) => {
    if (!el) return false;
    const [box, { top, bottom }] = [scroller.getBoundingClientRect(), el.getBoundingClientRect()];
    return top >= box.top && bottom <= box.bottom;
  };
  scroller.scrollTo(0, 30_000);
  const group = () => Array.from(document.querySelectorAll<HTMLElement>('[data-row-id^="묶음"]')).find(isVisible);
  await expect.poll(() => group()?.dataset.rowId).toMatch(/묶음 1/);
  const id = group()!.dataset.rowId!;
  row(id).querySelector<HTMLElement>('.dd-outline-dot')!.click();
  await expect.poll(() => texts().length).toBe(9);
  await page.getByRole('button', { name: '처음', exact: true }).click();
  await expect.poll(() => isVisible(row(id))).toBe(true);
});

it('한글을 조합하는 동안 글자가 깨지지 않는다', async () => {
  open('feature-writing');
  await bullet('빵').click();
  await userEvent.keyboard('{Home}');
  const session = cdp() as unknown as { send: (method: string, params: object) => Promise<void> };
  const compose = (text: string) => session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  for (const text of ['ㅎ', '호', '홈']) await compose(text);
  // 조합 중에도 저장할 내용은 따라온다
  await expect.poll(() => texts().at(-1)).toBe('홈빵');
  await session.send('Input.insertText', { text: '호' });
  for (const text of ['ㅁ', '미', '밀']) await compose(text);
  await session.send('Input.insertText', { text: '밀' });
  await expect.poll(() => texts().at(-1)).toBe('호밀빵');
  await expect.element(file).toMatchTextContent(/"text": "호밀빵"/);
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => texts().slice(-2)).toEqual(['호밀', '빵']);
});
