import type { WebviewTag } from 'electron';
import type { PickedRegion } from '../../../common/webActions';

type Picked = Omit<PickedRegion, 'image'> & { box: { x: number; y: number; width: number; height: number } };

// 페이지 안에서 돈다. 글로 바꿔 보내므로 밖의 것을 쓰지 않는다
function pick(): Promise<Picked | null> {
  const SECRET = /passw|pwd|secret|token|cvv|cvc|card|otp|csrf|auth|비밀번호|카드번호|주민번호/i;
  const SHOWN = ['display', 'position', 'width', 'height', 'padding', 'margin', 'gap', 'grid-template-columns', 'flex-direction', 'justify-content', 'align-items', 'color', 'background-color', 'background-image', 'border', 'border-radius', 'box-shadow', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align'];
  const CANCEL = 'web-region-cancel';
  document.dispatchEvent(new Event(CANCEL));

  const selectorOf = (element: Element): string => {
    const isOnly = (selector: string) => document.querySelectorAll(selector).length === 1;
    const steps: string[] = [];
    for (let at: Element | null = element; at && at !== document.body && at !== document.documentElement; at = at.parentElement) {
      const id = at.id && `#${CSS.escape(at.id)}`;
      if (id && isOnly(id)) return [id, ...steps].join(' > ');
      const { tagName } = at;
      const same = [...(at.parentElement?.children ?? [])].filter((each) => each.tagName === tagName);
      steps.unshift(same.length > 1 ? `${tagName.toLowerCase()}:nth-of-type(${same.indexOf(at) + 1})` : tagName.toLowerCase());
    }
    return ['body', ...steps].join(' > ');
  };
  /** 스크립트는 빼고 비밀번호 같은 값은 가린다 */
  const htmlOf = (element: Element): string => {
    const copy = element.cloneNode(true) as Element;
    for (const each of [copy, ...copy.querySelectorAll('*')]) {
      if (/^(script|noscript|template)$/i.test(each.tagName)) each.remove();
      const hints = ['type', 'name', 'id', 'autocomplete'].map((name) => each.getAttribute(name) ?? '').join(' ');
      if (each.hasAttribute('value') && (/\b(password|hidden)\b/i.test(hints) || SECRET.test(hints))) each.setAttribute('value', '[가림]');
      for (const { name } of [...each.attributes]) if (/^on|^nonce$/i.test(name)) each.removeAttribute(name);
    }
    return copy.outerHTML.slice(0, 100_000);
  };

  return new Promise((resolve) => {
    // 페이지의 스타일이 닿지 않게 하고, 떠 있는 창 위에도 놓이게 맨 위 층에 둔다
    const cover = document.createElement('div');
    cover.setAttribute('popover', 'manual');
    const style = (element: HTMLElement, css: string) => void (element.style.cssText = css);
    style(cover, 'all:initial;position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:transparent;cursor:crosshair;overflow:hidden;z-index:2147483647');
    const frame = document.createElement('div');
    const hint = document.createElement('div');
    hint.textContent = '분석할 자리를 누르거나 네모로 끄세요 · Esc 그만두기';
    style(hint, 'all:initial;position:absolute;top:12px;left:50%;transform:translateX(-50%);padding:6px 12px;border-radius:6px;background:rgba(20,20,20,.9);color:white;font:13px/20px sans-serif;white-space:nowrap;pointer-events:none');
    cover.append(frame, hint);
    document.documentElement.append(cover);
    cover.showPopover?.();
    const draw = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) =>
      style(frame, `all:initial;position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px;box-sizing:border-box;border:2px solid dodgerblue;background:rgba(30,144,255,.15);pointer-events:none`);

    let from: { x: number; y: number } | null = null;
    const at = (x: number, y: number): Element | null => {
      cover.style.pointerEvents = 'none';
      const found = document.elementFromPoint(x, y);
      cover.style.pointerEvents = 'auto';
      return found;
    };
    const rectTo = ({ clientX, clientY }: MouseEvent) => {
      const x = Math.max(0, Math.min(clientX, innerWidth));
      const y = Math.max(0, Math.min(clientY, innerHeight));
      return { x: Math.min(from!.x, x), y: Math.min(from!.y, y), width: Math.abs(x - from!.x), height: Math.abs(y - from!.y) };
    };
    const isDrag = ({ width, height }: { width: number; height: number }) => width > 6 || height > 6;
    const end = (result: Picked | null) => {
      controller.abort();
      cover.remove();
      // 덮개가 사라진 화면이 그려진 뒤에 찍히게 한다
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(result)));
    };
    const finish = (element: Element | null, drawn: { x: number; y: number; width: number; height: number } | null) => {
      if (!element) return end(null);
      const { left, top, right, bottom } = element.getBoundingClientRect();
      const x = Math.max(0, left);
      const y = Math.max(0, top);
      const box = drawn ?? { x, y, width: Math.min(innerWidth, right) - x, height: Math.min(innerHeight, bottom) - y };
      const computed = getComputedStyle(element);
      cover.remove();
      end({
        selector: selectorOf(element),
        text: ((element as HTMLElement).innerText ?? '').trim().slice(0, 20_000),
        html: htmlOf(element),
        styles: Object.fromEntries(SHOWN.map((name) => [name, computed.getPropertyValue(name)]).filter(([, value]) => value && !/^(none|normal|auto|0px)$/.test(value))),
        width: innerWidth,
        box,
      });
    };
    const controller = new AbortController();
    const on = { signal: controller.signal, capture: true };
    const swallow = (event: Event) => (event.preventDefault(), event.stopImmediatePropagation());
    addEventListener('pointerdown', (event) => {
      swallow(event);
      if (event.button !== 0) return end(null);
      from = { x: event.clientX, y: event.clientY };
      cover.setPointerCapture(event.pointerId);
    }, on);
    addEventListener('pointermove', (event) => {
      swallow(event);
      if (from && isDrag(rectTo(event))) return draw(rectTo(event));
      const over = at(event.clientX, event.clientY)?.getBoundingClientRect();
      if (over) draw(over);
    }, on);
    addEventListener('pointerup', (event) => {
      swallow(event);
      if (!from) return;
      const drawn = rectTo(event);
      if (!isDrag(drawn)) return finish(at(event.clientX, event.clientY), null);
      if (drawn.width < 6 || drawn.height < 6) return void (from = null);
      // 그린 네모를 품는 가장 작은 것
      const { x, y, width, height } = drawn;
      let element = at(x + width / 2, y + height / 2);
      for (; element?.parentElement; element = element.parentElement) {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        if (left <= x + 4 && top <= y + 4 && right >= x + width - 4 && bottom >= y + height - 4) break;
      }
      finish(element, drawn);
    }, on);
    for (const name of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'dragstart']) addEventListener(name, swallow, on);
    addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      swallow(event);
      end(null);
    }, on);
    document.addEventListener(CANCEL, () => end(null), on);
  });
}

/** 고르는 중이면 그만둔다 */
export const cancelPick = (view: WebviewTag): void => void view.executeJavaScript(`document.dispatchEvent(new Event('web-region-cancel'))`).catch(() => undefined);

/** 사람이 화면에서 자리를 고른다. 그만두거나 다른 페이지로 가면 null */
export async function pickRegion(view: WebviewTag): Promise<PickedRegion | null> {
  view.focus();
  let leave = () => {};
  const left = new Promise<null>((resolve) => (leave = () => resolve(null)));
  view.addEventListener('did-navigate', leave);
  view.addEventListener('destroyed', leave);
  try {
    const picked = await Promise.race([view.executeJavaScript(`(${pick.toString()})()`) as Promise<Picked | null>, left]);
    if (!picked) return null;
    const { box, ...region } = picked;
    const [x, y] = [Math.floor(box.x), Math.floor(box.y)];
    const image = await view.capturePage({ x, y, width: Math.max(1, Math.ceil(box.x + box.width) - x), height: Math.max(1, Math.ceil(box.y + box.height) - y) });
    const data = image.toDataURL().split(',')[1] ?? '';
    return { ...region, image: data === '' ? null : Uint8Array.from(atob(data), (each) => each.charCodeAt(0)) };
  } finally {
    view.removeEventListener('did-navigate', leave);
    view.removeEventListener('destroyed', leave);
  }
}
