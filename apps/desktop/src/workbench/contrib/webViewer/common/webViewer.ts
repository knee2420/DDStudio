export const WEB_PANEL = 'web';
/** 본체의 `WEB_PARTITION`과 같아야 붙는다 */
export const WEB_PARTITION = 'persist:web';

/** 주소 칸에 친 것을 웹 주소로. 웹 주소가 아니면 null */
export function toWebUrl(typed: string): string | null {
  const text = typed.trim();
  if (text === '' || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/]+:\d+(\/|$)/.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
export const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./, '');
