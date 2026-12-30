import { parseHTML } from 'linkedom';
import { cleanUrl } from '../core/address';
import type { FrameSnapshot, PageSnapshot, SnapshotNode } from '../core/types';

const SENSITIVE_NAME = /passw|pwd|secret|token|cvv|cvc|ssn|card[-_]?num|credit|otp|pin[-_]?code|auth[-_]?code|계좌|비밀번호|주민번호|카드번호/i;
const SENSITIVE_AUTOCOMPLETE = /password|cc-number|cc-csc|cc-exp|one-time-code/i;
const MAX_DEFAULT_NODES = 160;
const INTERACTIVE_TAGS = new Set(['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'SUMMARY']);
const INTERACTIVE_ROLES = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option']);

const whole = (text: string) => (/<body[\s>]/i.test(text) ? text : `<!doctype html><html><head></head><body>${text.replace(/<!doctype[^>]*>|<\/?(html|head)(\s[^>]*)?>/gi, '')}</body></html>`);
const clean = (text: string | null | undefined, max = 140) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function isSensitiveInput(node: Element): boolean {
  const tag = node.tagName.toUpperCase();
  if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
  const type = (node.getAttribute('type') ?? '').toLowerCase();
  if (type === 'password') return true;
  const autocomplete = node.getAttribute('autocomplete') ?? '';
  if (SENSITIVE_AUTOCOMPLETE.test(autocomplete)) return true;
  const hints = [node.getAttribute('name'), node.getAttribute('id'), node.getAttribute('aria-label'), node.getAttribute('placeholder')].filter(Boolean).join(' ');
  return SENSITIVE_NAME.test(hints);
}

function selectorOf(node: Element): string {
  const id = node.getAttribute('id')?.trim();
  if (id && /^[a-zA-Z][\w:-]*$/.test(id)) return `#${id}`;
  const testId = node.getAttribute('data-testid')?.trim();
  if (testId) return `[data-testid="${testId.replaceAll('"', '\\"')}"]`;
  const tag = node.tagName.toLowerCase();
  const name = node.getAttribute('name')?.trim();
  if (name && (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button')) {
    return `${tag}[name="${name.replaceAll('"', '\\"')}"]`;
  }
  const parts: string[] = [];
  let current: Element | null = node;
  while (current && current.tagName.toLowerCase() !== 'body' && parts.length < 4) {
    const currentTag = current.tagName.toLowerCase();
    const parent: Element | null = current.parentElement;
    if (!parent) {
      parts.unshift(currentTag);
      break;
    }
    const siblings = [...parent.children].filter((child) => child.tagName === current!.tagName);
    const index = siblings.indexOf(current);
    parts.unshift(siblings.length > 1 ? `${currentTag}:nth-of-type(${index + 1})` : currentTag);
    current = parent;
  }
  return parts.join(' > ') || tag;
}

function roleOf(node: Element): string {
  const explicit = node.getAttribute('role')?.trim().toLowerCase();
  if (explicit) return explicit;
  const tag = node.tagName.toUpperCase();
  if (tag === 'A') return 'link';
  if (tag === 'BUTTON' || tag === 'SUMMARY') return 'button';
  if (tag === 'TEXTAREA') return 'textbox';
  if (tag === 'SELECT') return 'combobox';
  if (tag === 'INPUT') {
    const type = (node.getAttribute('type') ?? 'text').toLowerCase();
    if (type === 'submit' || type === 'button' || type === 'reset') return 'button';
    if (type === 'checkbox') return 'checkbox';
    if (type === 'radio') return 'radio';
    if (type === 'search') return 'searchbox';
    return 'textbox';
  }
  if (/^H[1-6]$/.test(tag)) return 'heading';
  return tag.toLowerCase();
}

function labelOf(node: Element, doc: Document): string {
  const aria = clean(node.getAttribute('aria-label'));
  if (aria) return aria;
  const id = node.getAttribute('id')?.trim();
  if (id) {
    const label = doc.querySelector(`label[for="${id.replaceAll('"', '\\"')}"]`);
    const text = clean(label?.textContent);
    if (text) return text;
  }
  const tag = node.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return clean(node.getAttribute('placeholder') || node.getAttribute('title') || node.getAttribute('name') || node.getAttribute('value'));
  }
  return clean(node.textContent || node.getAttribute('title') || node.getAttribute('alt'));
}

function isHidden(node: Element): boolean {
  if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return true;
  if (node.tagName.toUpperCase() === 'INPUT' && (node.getAttribute('type') ?? '').toLowerCase() === 'hidden') return true;
  const style = (node.getAttribute('style') ?? '').replace(/\s+/g, '').toLowerCase();
  return style.includes('display:none') || style.includes('visibility:hidden');
}

/**
 * 페이지를 접근성 트리 + `[eN]` ref 개요로 변환한다 (`claude-in-chrome` / `@playwright/mcp` 방식).
 * 비밀번호·토큰·카드 등 민감 입력값은 자동으로 `[REDACTED]` 처리한다.
 */
export function buildPageSnapshot(html: string, url: string, options: { frames?: readonly FrameSnapshot[]; maxNodes?: number } = {}): PageSnapshot {
  const maxNodes = options.maxNodes ?? MAX_DEFAULT_NODES;
  const nodes: SnapshotNode[] = [];
  const lines: string[] = [];
  let redactedCount = 0;
  let seq = 0;
  let title = '';

  const scan = (rawHtml: string, baseUrl: string, frameUrl?: string) => {
    const { document } = parseHTML(whole(rawHtml));
    if (!title && !frameUrl) title = clean(document.querySelector('title')?.textContent, 180) || baseUrl;
    if (frameUrl) lines.push(`\n--- [iframe: ${frameUrl}] ---`);
    const root = document.body;
    if (!root) return;

    for (const element of root.querySelectorAll('h1, h2, h3, h4, a[href], button, input, textarea, select, summary, [role], p, li')) {
      if (nodes.length >= maxNodes && lines.length >= maxNodes * 2) break;
      if (element.closest('script, style, noscript, template, svg')) continue;
      if (isHidden(element)) continue;

      const tag = element.tagName.toUpperCase();
      const explicitRole = element.getAttribute('role')?.trim().toLowerCase() ?? '';
      const isInteractive = INTERACTIVE_TAGS.has(tag) || INTERACTIVE_ROLES.has(explicitRole);

      if (/^H[1-4]$/.test(tag)) {
        const heading = clean(element.textContent, 140);
        if (heading) lines.push(`[${tag.toLowerCase()}] ${heading}`);
        continue;
      }

      if (isInteractive) {
        if (nodes.length >= maxNodes) continue;
        const role = roleOf(element);
        const name = labelOf(element, document);
        const sensitive = isSensitiveInput(element);
        let href: string | undefined;
        if (tag === 'A') {
          const rawHref = element.getAttribute('href');
          if (rawHref) {
            try {
              href = cleanUrl(rawHref, baseUrl);
            } catch {
              href = undefined;
            }
          }
        }
        if (!name && !href && role !== 'textbox' && role !== 'searchbox' && role !== 'combobox') continue;
        const rawValue = tag === 'INPUT' || tag === 'TEXTAREA' ? (element.getAttribute('value') ?? element.textContent ?? '').trim() : '';
        const value = sensitive ? '[REDACTED]' : rawValue ? rawValue.slice(0, 80) : undefined;
        if (sensitive) redactedCount += 1;
        const ref = `e${(seq += 1)}`;
        const disabled = element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true' || undefined;
        const checked = element.hasAttribute('checked') || element.getAttribute('aria-checked') === 'true' || undefined;
        nodes.push({
          ref,
          role,
          name: name || role,
          selector: selectorOf(element),
          ...(value !== undefined && { value }),
          ...(href && { href }),
          ...(sensitive && { sensitive: true }),
          ...(disabled && { disabled }),
          ...(checked && { checked }),
          ...(frameUrl && { frameUrl }),
        });
        const attrs = [
          value !== undefined && `value=${JSON.stringify(value)}`,
          checked && 'checked',
          disabled && 'disabled',
          sensitive && 'sensitive',
          href && `-> ${href}`,
        ]
          .filter(Boolean)
          .join(' ');
        lines.push(`[${role} ${ref}] ${name ? `"${name}"` : '(이름 없음)'}${attrs ? ` ${attrs}` : ''}`);
        continue;
      }

      // 짧은 안내나 문단 텍스트는 중복되지 않는 선에서 문맥으로 넣는다
      if ((tag === 'P' || tag === 'LI') && !element.querySelector('a, button, input, p, li')) {
        const text = clean(element.textContent, 160);
        if (text.length >= 12 && lines.length < maxNodes * 2) lines.push(`  ${text}`);
      }
    }
  };

  scan(html, url);
  for (const frame of options.frames ?? []) {
    if (frame.html.trim()) scan(frame.html, frame.url, frame.url);
  }
  return { url, title: title || url, outline: lines.join('\n').trim(), nodes, redactedCount };
}
