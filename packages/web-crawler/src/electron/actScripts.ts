import type { ActTarget } from '../core/viewer';

// 페이지 안의 격리된 자리에서 돈다. 글로 바꿔 보내므로 저마다 밖의 것을 쓰지 않는다

export interface AimGiven {
  /** null이면 지금 초점이 있는 곳 */
  selector: string | null;
  kind: 'click' | 'hover' | 'type' | 'select' | 'enter';
  /** 내 계정으로 보고 있는지. 그러면 더 자주 묻는다 */
  signedIn: boolean;
  /** 사람이 준 안쪽 서버인지. 만들고 있는 화면을 눌러 보는 것이라 덜 묻는다 */
  inside: boolean;
}
export interface Aimed extends ActTarget {
  x: number;
  y: number;
  /** 묻는 사이에 다른 것으로 바뀌었는지 견준다 */
  mark: string;
}

/** 무엇을 누르는지 보고, 그냥 해도 되는지 정한다. 페이지가 적은 이름보다 하는 일을 먼저 본다. 애매하면 묻는다 */
export function aim({ selector, kind, signedIn, inside }: AimGiven): Aimed | string {
  const PAY = /결제|구매하|바로\s?구매|주문하|주문\s?완료|송금|이체|후원하|충전하|\bpay\b|pay now|\bbuy\b|purchase|check\s?out|place (your )?order|order now|donate/i;
  const SIGN = /로그인|회원\s?가입|본인\s?인증|간편\s?인증|log\s?-?in\b|sign\s?-?(in|up)\b|create (an )?account|continue with (google|apple|facebook|microsoft|github)/i;
  const ROBOT = /로봇이 아닙니다|not a robot|verify you are human|사람인지 확인/i;
  const CHANGES = /삭제|제거|탈퇴|해지|취소|비우기|보내기|전송|제출|등록|게시|발행|작성|저장|변경|설정|적용|공유|초대|팔로우|좋아요|추천하|구독|신청|예약|담기|장바구니|로그아웃|동의|수락|승인|거절|확인|완료|업로드|내려받|다운로드|delete|remove|send|submit|\bpost\b|publish|save|update|share|invite|follow|\blike\b|subscribe|\bcart\b|log\s?-?out|sign\s?-?out|agree|accept|confirm|apply|\bbook\b|reserve|\bvote\b|upload|download|reset|clear|cancel|connect|install|enable|disable/i;
  const OPENS = /메뉴|더\s?보기|펼치|펼쳐|접기|닫기|다음|이전|보기|열기|\bmenu\b|\bmore\b|\bnext\b|\bprev|\bclose\b|expand|collapse|\bshow\b|\bhide\b|\bopen\b|toggle|slide|carousel/i;
  const SECRET = /passw|passcode|pwd|\botp\b|one-time|cvv|cvc|card.?num|cc-|security.?code|\bssn\b|비밀번호|인증\s?번호|카드\s?번호|주민|계좌|보안\s?코드/i;
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);

  let given: Element | null;
  try {
    given = selector === null ? document.activeElement : document.querySelector(selector);
  } catch {
    return 'invalid';
  }
  if (!given) return 'missing';
  const USABLE = 'a[href], button, input, select, textarea, summary, [contenteditable=""], [contenteditable=true], [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=switch], [role=checkbox], [role=radio]';
  const labelled = given.closest('label')?.control ?? null;
  const target = given.closest(USABLE) ?? labelled ?? given;
  const tag = target.tagName.toLowerCase();
  const input = target instanceof HTMLInputElement ? target : null;
  const type = input?.type ?? '';
  const role = target.getAttribute('role') ?? (tag === 'a' ? 'link' : tag === 'input' ? type : tag);
  const ownLabel = 'labels' in target ? clean((target as HTMLInputElement).labels?.[0]?.textContent) : '';
  const labelledBy = target.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(' ');
  const isButtonInput = /^(submit|button|reset|image)$/.test(type);
  const name = clean(target.getAttribute('aria-label') || labelledBy || ownLabel || (isButtonInput ? input!.value : '') || (target as HTMLElement).innerText || target.getAttribute('placeholder') || target.getAttribute('title') || target.querySelector('img')?.alt || target.getAttribute('name'));
  /** 보이는 글과 적어 둔 이름이 다를 수 있어 함께 본다 */
  const words = [name, (target as HTMLElement).innerText ?? '', target.getAttribute('title') ?? '', isButtonInput ? input!.value : ''].join(' ').slice(0, 400);
  const form = 'form' in target ? ((target as HTMLButtonElement).form ?? null) : target.closest('form');
  const hintsOf = (each: Element) => ['name', 'id', 'autocomplete', 'placeholder', 'aria-label'].map((key) => each.getAttribute(key) ?? '').join(' ');
  const isSecret = (each: Element) => each.getAttribute('type') === 'password' || SECRET.test(hintsOf(each));
  const fields = form ? [...form.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), textarea, select')] : [];
  const isSearch = (each: Element) => each.getAttribute('type') === 'search' || each.getAttribute('role') === 'searchbox' || each.closest('[role=search], search') !== null || (each.tagName === 'INPUT' && /(^|[\s_-])(q|query|search|keyword|kwd)([\s_-]|$)|검색|찾기/i.test(hintsOf(each)));
  const isSearchForm = form !== null && fields.length > 0 && !fields.some(isSecret) && fields.some(isSearch) && !fields.some((each) => each.tagName === 'TEXTAREA');
  const isSubmit = (tag === 'button' && (target as HTMLButtonElement).type === 'submit' && form !== null) || /^(submit|image)$/.test(type);
  const href = tag === 'a' ? (target as HTMLAnchorElement).href : '';
  const isMove = /^https?:/i.test(href) && !/^\s*(#|javascript:)/i.test(target.getAttribute('href') ?? '');

  const judge = (): [ActTarget['risk'], string] => {
    if (tag === 'iframe' || target.closest('.g-recaptcha, .h-captcha, .cf-turnstile') || ROBOT.test(words)) return ['never', '다른 곳을 끼워 넣은 칸이나 로봇 확인은 사람이 합니다'];
    if (type === 'file') return ['never', '파일을 골라 올리는 것은 사람이 합니다'];
    if (kind === 'hover') return ['free', ''];
    if (isSecret(target)) return ['never', '비밀번호, 인증번호, 카드 번호는 사람이 넣습니다'];
    if (kind === 'type') {
      if (isSearch(target) || inside) return ['free', ''];
      return ['type', '이 칸에 글을 적습니다'];
    }
    if (kind === 'select') return signedIn || CHANGES.test(words) ? ['ask', '고른 것을 바꿉니다'] : ['free', ''];
    if (kind === 'click' && (tag === 'select' || /^(date|time|month|week|datetime-local|color)$/.test(type))) return ['never', '고르는 창이 뜨는 칸입니다. select나 type으로 바꾸세요'];
    if (kind === 'enter') {
      if (target === document.body || target === document.documentElement) return ['free', ''];
      if (/^(textarea)$/.test(tag) || (target as HTMLElement).isContentEditable) return ['ask', 'Enter로 보내질 수 있습니다'];
    }
    const submits = isSubmit || (kind === 'enter' && form !== null && input !== null && !isButtonInput);
    if (submits && fields.some(isSecret)) return ['never', '로그인이나 결제 정보를 보내는 것은 사람이 합니다'];
    if (isMove) {
      if (/[/=&?]((log|sign)[-_]?(out|off)|delete|remove|unsubscribe|withdraw|(add[-_]to[-_])?cart|checkout|purchase|buy|like|vote)(?=$|[/=&?.])/i.test(href) || target.hasAttribute('data-method') || /로그아웃|삭제|탈퇴|해지|log\s?-?out|sign\s?-?out|delete|unsubscribe/i.test(words)) return ['ask', '누르기만 해도 바뀔 수 있는 링크입니다'];
      return ['free', ''];
    }
    const isText = tag === 'textarea' || (input !== null && !isButtonInput && !/^(checkbox|radio)$/.test(type)) || (target as HTMLElement).isContentEditable;
    if (kind === 'click' && isText) return ['free', ''];
    if (role !== 'tab' && !/후기|내역|안내|방법/.test(words) && PAY.test(words)) return ['never', '결제나 주문은 사람이 합니다'];
    if (SIGN.test(words) && role !== 'tab') return ['never', '로그인과 가입은 사람이 합니다'];
    if (isSearchForm && (submits || !CHANGES.test(words))) return ['free', ''];
    if (submits) return ['ask', '적은 것을 사이트로 보냅니다'];
    if (CHANGES.test(words)) return ['ask', '누르면 무언가 바뀔 수 있습니다'];
    if (role === 'tab' || tag === 'summary' || (role === 'menuitem' && !signedIn)) return ['free', ''];
    if (['aria-expanded', 'aria-haspopup'].some((key) => target.hasAttribute(key))) return ['free', ''];
    if (/^(checkbox|radio|switch|option)$/.test(role)) return signedIn ? ['ask', '고른 것을 바꿉니다'] : ['free', ''];
    if (inside || (!signedIn && form === null && OPENS.test(words) && target.matches(USABLE))) return ['free', ''];
    return ['ask', '눌렀을 때 무슨 일이 생기는지 미리 알 수 없습니다'];
  };
  const [risk, why] = judge();

  if (kind !== 'enter') given.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const box = (kind === 'click' && given.getClientRects().length === 0 ? target : given).getBoundingClientRect();
  const left = Math.max(0, box.left);
  const top = Math.max(0, box.top);
  const x = (left + Math.min(innerWidth, box.right)) / 2;
  const y = (top + Math.min(innerHeight, box.bottom)) / 2;
  if (kind === 'click' || kind === 'hover') {
    if (box.width < 1 || box.height < 1 || getComputedStyle(given).visibility === 'hidden') return 'hidden';
    if (target.matches(':disabled, [aria-disabled=true]')) return 'disabled';
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    const host = hit?.getRootNode() instanceof ShadowRoot ? (hit.getRootNode() as ShadowRoot).host : null;
    const isSame = hit !== null && (target.contains(hit) || given.contains(hit) || (host !== null && target.contains(host)) || hit.closest('label')?.control === target);
    if (!isSame) return `covered:${clean((hit as HTMLElement | null)?.innerText) || hit?.tagName.toLowerCase() || ''}`;
  }
  return { risk, why, role, name, x, y, mark: [tag, role, words, href, form?.action ?? '', form?.method ?? '', risk].join('|') };
}

/** 적을 칸에 초점을 두고 있던 글을 고른다. 그 위에 적으면 바뀐다. 날짜처럼 칠 수 없는 칸은 값을 넣는다 */
export function ready({ selector, text }: { selector: string; text: string }): 'type' | 'done' | 'missing' | 'readonly' {
  const found = document.querySelector<HTMLElement>(selector);
  const target = found?.closest<HTMLElement>('input, textarea, [contenteditable=""], [contenteditable=true]') ?? (found instanceof HTMLLabelElement ? found.control : null);
  if (!target) return 'missing';
  if (target.matches(':disabled, [readonly], [aria-disabled=true], [type=checkbox], [type=radio], [type=button], [type=submit], [type=hidden]')) return 'readonly';
  target.focus({ preventScroll: true });
  if (target instanceof HTMLInputElement && /^(date|time|month|week|datetime-local|color|range)$/.test(target.type)) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(target, text);
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return 'done';
  }
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) target.select();
  else getSelection()?.selectAllChildren(target);
  return 'type';
}

export function focusOn(selector: string): boolean {
  const target = document.querySelector<HTMLElement>(selector);
  target?.focus({ preventScroll: true });
  return target !== null;
}

/** 목록에서 고른다. 값이나 보이는 글로 */
export function choose({ selector, option }: { selector: string; option: string }): true | string[] | null {
  const target = document.querySelector(selector);
  if (!(target instanceof HTMLSelectElement)) return null;
  const found = [...target.options].find((each) => !each.disabled && (each.value === option || each.text.trim() === option.trim()));
  if (!found) return [...target.options].slice(0, 50).map((each) => each.text.trim());
  target.focus({ preventScroll: true });
  target.value = found.value;
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** 페이지의 주인이 부를 수 있는, 사람의 화면이나 클립보드에 닿는 것을 막는다. 페이지의 자리에서 돈다 */
export function hush(): void {
  const refuse = () => Promise.reject(new DOMException('막혀 있습니다', 'NotAllowedError'));
  const set = (owner: object, name: string, value: unknown) => {
    if (name in owner) Object.defineProperty(owner, name, { value, configurable: true, writable: true });
  };
  set(window, 'print', () => undefined);
  for (const name of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) set(window, name, refuse);
  set(HTMLInputElement.prototype, 'showPicker', () => undefined);
  set(HTMLSelectElement.prototype, 'showPicker', () => undefined);
  const { execCommand } = Document.prototype;
  set(Document.prototype, 'execCommand', function (this: Document, command: string, ...rest: [boolean?, string?]) {
    return /^(copy|cut|paste)$/i.test(command) ? false : execCommand.call(this, command, ...rest);
  });
}
