import type { CopiedPage } from '../core/savedPage';

// 페이지 안의 격리된 자리에서 도는 것. 글로 바꿔 보내므로 저마다 밖의 것을 쓰지 않는다

export interface Measured {
  url: string;
  title: string;
  type: string;
  width: number;
  viewHeight: number;
  height: number;
  top: number;
  text: number;
  pending: number;
  html: string;
}

/** 크기를 재고, 주면 그 높이로 내려간다. 문서가 아니라 안쪽 칸이 구르는 화면도 있다 */
export function measure(scrollTo: number | null): Measured {
  const root = document.scrollingElement ?? document.documentElement;
  let scroller: Element = root;
  if (root.scrollHeight <= innerHeight + 50) {
    let largest = innerWidth * innerHeight * 0.3;
    for (const each of document.querySelectorAll('body *')) {
      const area = each.clientWidth * each.clientHeight;
      if (each.scrollHeight > each.clientHeight + 50 && area > largest && /auto|scroll/.test(getComputedStyle(each).overflowY)) {
        largest = area;
        scroller = each;
      }
    }
  }
  if (scrollTo !== null) scroller.scrollTo({ top: scrollTo, behavior: 'instant' });
  const text = document.body?.innerText.length ?? 0;
  const pending = [...document.images].filter((image) => {
    const { top, bottom } = image.getBoundingClientRect();
    return !image.complete && bottom > 0 && top < innerHeight;
  }).length;
  return {
    url: location.href,
    title: document.title,
    type: document.contentType,
    width: innerWidth,
    viewHeight: innerHeight,
    height: scroller === root ? Math.max(root.scrollHeight, innerHeight) : scroller.scrollHeight + innerHeight - scroller.clientHeight,
    top: Math.round(scroller.scrollTop),
    text,
    pending,
    // 막는 화면인지는 글이 거의 없을 때만 본다
    html: text < 600 ? document.documentElement.outerHTML.slice(0, 200_000) : '',
  };
}

/** 그 자리를 화면에 들이고 어디인지 알려 준다. 없으면 null */
export function locate(selector: string): { x: number; y: number; width: number; height: number; whole: number } | null | 'invalid' {
  let found: Element | null;
  try {
    found = document.querySelector(selector);
  } catch {
    return 'invalid';
  }
  if (!found) return null;
  const isTall = found.getBoundingClientRect().height > innerHeight;
  found.scrollIntoView({ block: isTall ? 'start' : 'center', behavior: 'instant' });
  const box = found.getBoundingClientRect();
  const x = Math.max(0, box.left);
  const y = Math.max(0, box.top);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(Math.min(innerWidth, box.right) - x), height: Math.round(Math.min(innerHeight, box.bottom) - y), whole: Math.round(box.height) };
}

export function look() {
  const MAX_ELEMENTS = 6_000;
  const clean = (text: string | null | undefined, max: number) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const pathOf = (element: Element): string => {
    if (element.id && document.querySelectorAll(`#${CSS.escape(element.id)}`).length === 1) return `#${CSS.escape(element.id)}`;
    const steps: string[] = [];
    for (let at: Element | null = element; at && at !== document.body && at !== document.documentElement; at = at.parentElement) {
      if (at !== element && at.id && document.querySelectorAll(`#${CSS.escape(at.id)}`).length === 1) {
        steps.unshift(`#${CSS.escape(at.id)}`);
        return steps.join(' > ');
      }
      const { tagName } = at;
      const same = [...(at.parentElement?.children ?? [])].filter((each) => each.tagName === tagName);
      steps.unshift(same.length > 1 ? `${tagName.toLowerCase()}:nth-of-type(${same.indexOf(at) + 1})` : tagName.toLowerCase());
    }
    return ['body', ...steps].join(' > ');
  };
  const layoutOf = ({ display, flexDirection, gridTemplateColumns, gap, position }: CSSStyleDeclaration) => {
    const inner = display.includes('flex') ? `flex ${flexDirection}` : display.includes('grid') ? `grid ${gridTemplateColumns === 'none' ? 1 : gridTemplateColumns.split(' ').length}열` : display;
    return [inner, /flex|grid/.test(display) && gap !== 'normal' && gap !== '0px' ? `간격 ${gap}` : '', position === 'sticky' || position === 'fixed' ? position : ''].filter(Boolean).join(' · ');
  };
  const tallies = { textColors: new Map<string, number>(), backgrounds: new Map<string, number>(), borders: new Map<string, number>(), fonts: new Map<string, number>(), spacing: new Map<string, number>(), radii: new Map<string, number>(), shadows: new Map<string, number>() };
  const add = (tally: Map<string, number>, value: string, amount: number) => void tally.set(value, (tally.get(value) ?? 0) + amount);
  const top = (tally: Map<string, number>, max = 10) => {
    const total = [...tally.values()].reduce((sum, amount) => sum + amount, 0);
    return [...tally].sort(([, a], [, b]) => b - a).slice(0, max).map(([value, amount]) => ({ value, share: Math.round((amount / total) * 1_000) / 10 }));
  };
  const isClear = (color: string) => color === 'transparent' || /(?:,|\/)\s*0\)$/.test(color);
  const fontOf = ({ fontFamily, fontSize, lineHeight, fontWeight }: CSSStyleDeclaration) => `${fontFamily.split(',')[0]!.replaceAll('"', '').trim()} ${fontSize}/${lineHeight} ${fontWeight}`;

  const every = [...document.querySelectorAll('body *')].filter((each) => !each.closest('svg') || each.tagName.toLowerCase() === 'svg');
  const groups = new Map<string, Element[]>();
  const seen: { element: Element; box: DOMRect; style: CSSStyleDeclaration }[] = [];
  for (const element of every) {
    if (seen.length >= MAX_ELEMENTS) break;
    if (/^(script|style|noscript|template|link|meta)$/i.test(element.tagName)) continue;
    const box = element.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) continue;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.opacity === '0') continue;
    seen.push({ element, box, style });
    const words = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).reduce((sum, node) => sum + (node.textContent ?? '').trim().length, 0);
    if (words > 0) {
      add(tallies.textColors, style.color, words);
      add(tallies.fonts, fontOf(style), words);
    }
    if (!isClear(style.backgroundColor)) add(tallies.backgrounds, style.backgroundColor, box.width * box.height);
    if (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== 'none') add(tallies.borders, `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`, 1);
    for (const space of new Set([style.paddingTop, style.paddingLeft, style.marginTop, style.marginBottom, style.rowGap, style.columnGap])) if (parseFloat(space) > 0) add(tallies.spacing, space, 1);
    if (style.borderTopLeftRadius !== '0px') add(tallies.radii, style.borderTopLeftRadius, 1);
    if (style.boxShadow !== 'none') add(tallies.shadows, style.boxShadow, 1);
    const names = [...element.classList].sort();
    if (names.length > 0 || /^(li|button|article|tr)$/i.test(element.tagName)) {
      const key = [element.tagName.toLowerCase(), ...names].join('.');
      const group = groups.get(key);
      if (group) group.push(element);
      else groups.set(key, [element]);
    }
  }

  const headingIn = (element: Element) => clean(element.getAttribute('aria-label') ?? element.querySelector('h1, h2, h3, h4, legend')?.textContent, 80);
  const landmarks = new Set<Element>(document.querySelectorAll('header, nav, main, section, article, aside, footer, form, dialog[open], [role=banner], [role=navigation], [role=main], [role=complementary], [role=contentinfo], [role=dialog], [role=search], [role=tablist]'));
  // 의미를 적지 않은 페이지는 몸통을 나눈 덩어리로 본다
  let body: Element | null = document.body;
  while (body && [...body.children].filter((each) => each.getBoundingClientRect().height > 80).length === 1) body = [...body.children].find((each) => each.getBoundingClientRect().height > 80) ?? null;
  for (const each of body?.children ?? []) landmarks.add(each);
  const scrolled = scrollY;
  const sections = seen
    .filter(({ element, box }) => landmarks.has(element) && box.height >= 40 && box.width >= 80)
    .map(({ element, box, style }) => ({ kind: element.getAttribute('role') ?? element.tagName.toLowerCase(), heading: headingIn(element), selector: pathOf(element), layout: layoutOf(style), top: Math.round(box.top + scrolled), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height) }))
    .sort((a, b) => a.top - b.top || a.left - b.left || b.height - a.height);

  const looks = new Map(seen.map((each) => [each.element, each]));
  const parts = [...groups]
    .filter(([, members]) => members.length >= 3)
    .map(([name, members]) => {
      const { element, box, style } = looks.get(members[0]!)!;
      return {
        area: members.length * box.width * box.height,
        part: {
          name: name.slice(0, 160),
          count: members.length,
          selector: pathOf(element),
          sample: clean((element as HTMLElement).innerText, 80),
          width: Math.round(box.width),
          height: Math.round(box.height),
          style: [layoutOf(style), fontOf(style), `글자 ${style.color}`, isClear(style.backgroundColor) ? '' : `배경 ${style.backgroundColor}`, style.padding === '0px' ? '' : `안쪽 ${style.padding}`, style.borderTopLeftRadius === '0px' ? '' : `둥글기 ${style.borderTopLeftRadius}`, style.boxShadow === 'none' ? '' : `그림자 ${style.boxShadow}`].filter(Boolean).join(' · ').slice(0, 300),
        },
      };
    })
    .sort((a, b) => b.area - a.area)
    .slice(0, 24)
    .map(({ part }) => part);

  const usable = seen.filter(({ element }) => element.matches('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=menuitem], [role=switch], [role=checkbox]'));
  const nameOf = (element: Element) => {
    const labelled = element.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(' ');
    return clean(element.getAttribute('aria-label') || labelled || (element as HTMLInputElement).labels?.[0]?.textContent || (element as HTMLElement).innerText || element.getAttribute('placeholder') || element.getAttribute('title') || element.querySelector('img')?.alt, 80);
  };
  const controls = usable.slice(0, 80).map(({ element }) => ({
    role: element.getAttribute('role') ?? (element.tagName === 'A' ? 'link' : element.tagName === 'INPUT' ? (element as HTMLInputElement).type : element.tagName.toLowerCase()),
    name: nameOf(element),
    selector: pathOf(element),
    href: element.tagName === 'A' ? (element as HTMLAnchorElement).href.slice(0, 200) : null,
  }));

  const variables = new Map<string, string>();
  const breakpoints = new Set<string>();
  const rootStyle = getComputedStyle(document.documentElement);
  const readRules = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule && /width/.test(rule.conditionText)) breakpoints.add(rule.conditionText);
      if (rule instanceof CSSStyleRule && /(^|,)\s*(:root|html)\b/.test(rule.selectorText)) for (const name of rule.style) if (name.startsWith('--') && variables.size < 80) variables.set(name, rootStyle.getPropertyValue(name).trim().slice(0, 120));
      if (rule instanceof CSSGroupingRule) readRules(rule.cssRules);
    }
  };
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
    try {
      readRules(sheet.cssRules);
    } catch {
      // 다른 사이트에서 온 스타일은 속을 볼 수 없다
    }
  }

  return {
    description: clean(document.querySelector('meta[name=description], meta[property="og:description"]')?.getAttribute('content'), 300),
    language: document.documentElement.lang,
    headings: seen.filter(({ element }) => /^H[1-4]$/.test(element.tagName)).slice(0, 60).map(({ element }) => ({ level: Number(element.tagName[1]), text: clean(element.textContent, 120) })),
    sections: sections.slice(0, 40),
    parts,
    controls,
    textColors: top(tallies.textColors),
    backgrounds: top(tallies.backgrounds),
    borders: top(tallies.borders, 6),
    fonts: top(tallies.fonts, 12),
    spacing: top(tallies.spacing, 12),
    radii: top(tallies.radii, 6),
    shadows: top(tallies.shadows, 6),
    variables: [...variables].map(([name, value]) => ({ name, value })),
    breakpoints: [...breakpoints].slice(0, 20),
    counts: { elements: every.length, links: document.links.length, controls: usable.length, images: document.images.length, frames: document.querySelectorAll('iframe').length },
    cut: seen.length >= MAX_ELEMENTS || sections.length > 40,
  };
}

/** 고른 자리의 HTML. 읽을 것이 아닌 것은 비우고, 적힌 비밀은 가린다 */
export function readHtml({ selector, maxChars }: { selector: string; maxChars: number }) {
  let found: NodeListOf<Element>;
  try {
    found = document.querySelectorAll(selector);
  } catch {
    return 'invalid' as const;
  }
  const [first] = found;
  if (!first) return null;
  const copy = first.cloneNode(true) as Element;
  const SECRET = /passw|pwd|secret|token|cvv|cvc|card|otp|csrf|auth|비밀번호|카드번호|주민번호/i;
  for (const each of [copy, ...copy.querySelectorAll('*')]) {
    if (/^(script|style|noscript)$/i.test(each.tagName)) each.textContent = '';
    if (each.tagName.toLowerCase() === 'svg') each.replaceChildren();
    const hints = ['name', 'id', 'autocomplete', 'property'].map((name) => each.getAttribute(name) ?? '').join(' ');
    if (/^(password|hidden)$/i.test(each.getAttribute('type') ?? '') || SECRET.test(hints)) for (const name of ['value', 'content']) if (each.hasAttribute(name)) each.setAttribute(name, '[가림]');
    for (const { name, value } of [...each.attributes]) {
      if (/^(nonce|srcset|integrity)$/i.test(name)) each.removeAttribute(name);
      else if (value.length > 300) each.setAttribute(name, `${value.slice(0, 120)}…`);
    }
  }
  const comments = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
  const drop: Node[] = [];
  while (comments.nextNode()) drop.push(comments.currentNode);
  for (const each of drop) each.parentNode?.removeChild(each);
  const html = copy.outerHTML.replace(/\n\s*\n+/g, '\n');
  const computed = getComputedStyle(first);
  const names = ['display', 'position', 'width', 'height', 'margin', 'padding', 'gap', 'flex-direction', 'justify-content', 'align-items', 'grid-template-columns', 'color', 'background-color', 'background-image', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'border', 'border-radius', 'box-shadow', 'opacity', 'overflow', 'z-index', 'transition', 'cursor'];
  return { matches: found.length, html: html.slice(0, maxChars), cut: html.length > maxChars, style: Object.fromEntries(names.map((name) => [name, computed.getPropertyValue(name).slice(0, 200)])) };
}

/** 지금 모습을 그대로 옮길 수 있게 떼어 낸다. 스크립트는 빼고, 받을 것은 `saved-file:번호`로 적는다 */
export function copyPage(): CopiedPage {
  const SECRET = /passw|pwd|secret|token|cvv|cvc|card|otp|csrf|auth|비밀번호|카드번호|주민번호/i;
  const files: CopiedPage['files'] = [];
  const known = new Map<string, number>();
  const add = (kind: CopiedPage['files'][number]['kind'], url: string, text: string | null = null) => {
    const index = text === null ? known.get(url) : undefined;
    if (index !== undefined) return `saved-file:${index}`;
    files.push({ kind, url, text });
    if (text === null) known.set(url, files.length - 1);
    return `saved-file:${files.length - 1}`;
  };
  const isWeb = (url: string) => /^https?:/i.test(url);
  const originals = [document.documentElement, ...document.documentElement.querySelectorAll('*')];
  const copy = document.documentElement.cloneNode(true) as HTMLElement;
  const copies = [copy, ...copy.querySelectorAll('*')];
  const styleTag = (href: string) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.setAttribute('href', href);
    return link;
  };
  originals.forEach((from, index) => {
    const to = copies[index]!;
    for (const { name } of [...to.attributes]) if (/^on|^(nonce|integrity|srcset|imagesrcset|ping)$/i.test(name)) to.removeAttribute(name);
    const hints = ['name', 'id', 'autocomplete', 'property'].map((name) => to.getAttribute(name) ?? '').join(' ');
    if (/^(password|hidden)$/i.test(to.getAttribute('type') ?? '') || SECRET.test(hints)) for (const name of ['value', 'content']) if (to.hasAttribute(name)) to.setAttribute(name, '[가림]');
    if (/^(script|noscript|template|iframe|frame|object|embed|base)$/i.test(from.tagName)) return to.remove();
    if (from instanceof HTMLMetaElement && from.httpEquiv) return to.remove();
    if (from instanceof HTMLStyleElement) {
      // 스크립트가 넣은 스타일은 글로 적혀 있지 않다
      const written = from.textContent?.trim() ? from.textContent : [...(from.sheet?.cssRules ?? [])].map((rule) => rule.cssText).join('\n');
      return to.replaceWith(styleTag(add('style', '', written)));
    }
    if (from instanceof HTMLLinkElement) {
      if (/stylesheet/i.test(from.rel) && isWeb(from.href) && !from.disabled) to.setAttribute('href', add('style', from.href));
      else if (/icon/i.test(from.rel) && isWeb(from.href)) to.setAttribute('href', add('image', from.href));
      else to.remove();
      return;
    }
    if (from instanceof HTMLImageElement) {
      const url = from.currentSrc || from.src;
      if (isWeb(url)) to.setAttribute('src', add('image', url));
      to.removeAttribute('loading');
    } else if (from.tagName === 'SOURCE' && from.parentElement?.tagName === 'PICTURE') return to.remove();
    else if (from instanceof HTMLVideoElement && isWeb(from.poster)) to.setAttribute('poster', add('image', from.poster));
    if (from instanceof HTMLMediaElement || from instanceof HTMLSourceElement) to.removeAttribute('src');
    if (from instanceof HTMLAnchorElement && from.hasAttribute('href')) to.setAttribute('href', isWeb(from.href) ? from.href : '#');
    if (from instanceof HTMLFormElement) to.removeAttribute('action');
    if (from instanceof HTMLButtonElement || from instanceof HTMLInputElement) to.removeAttribute('formaction');
    const style = to.getAttribute('style');
    if (style && /url\(/i.test(style)) to.setAttribute('style', style.replace(/url\(\s*(["']?)(.*?)\1\s*\)/gi, (whole, _quote: string, each: string) => { const url = URL.parse(each, document.baseURI)?.href ?? ''; return isWeb(url) ? `url(${add('image', url)})` : whole; }));
  });
  for (const sheet of document.adoptedStyleSheets) copy.querySelector('head')?.append(styleTag(add('style', '', [...sheet.cssRules].map((rule) => rule.cssText).join('\n'))));
  const head = copy.querySelector('head');
  const charset = document.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  const policy = document.createElement('meta');
  policy.setAttribute('http-equiv', 'Content-Security-Policy');
  policy.setAttribute('content', "script-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'");
  head?.querySelector('meta[charset]')?.remove();
  head?.prepend(charset, policy);
  return { html: `<!doctype html>\n${copy.outerHTML}`, files };
}
