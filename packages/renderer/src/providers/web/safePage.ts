const DROP = 'script, noscript, template, iframe, frame, object, embed, base, link, meta, form, input, button, select, textarea, audio, video, dialog';

const STYLE = `
:root { color-scheme: light; }
body { box-sizing: border-box; max-width: 720px; margin: 0 auto; padding: 32px 24px 64px; overflow-wrap: anywhere; color: #1f2328; background: #fff; font: 1rem/1.75 system-ui, sans-serif; }
html { overflow: hidden; }
img { max-width: 100%; height: auto; }
table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
td, th { padding: 6px 10px; border: 1px solid #d0d7de; text-align: start; }
pre { overflow-x: auto; padding: 12px; background: #f6f8fa; white-space: pre-wrap; }
blockquote { margin-inline: 0; padding-inline-start: 16px; border-inline-start: 3px solid #d0d7de; color: #57606a; }
`;

function decode(bytes: Uint8Array): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  try {
    return new TextDecoder(/<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/**
 * 담아 둔 페이지를 가둬서 보일 모양으로 바꾼다. 가져온 쪽이 이미 걷어 냈어도 믿지 않고 다시 걷어 낸다.
 * 스크립트는 iframe의 sandbox가, 밖으로 나가는 요청은 CSP가 한 번 더 막는다.
 */
export function safePage(bytes: Uint8Array, { images, url }: { images: boolean; url?: string }): { html: string; hasImages: boolean } {
  const page = new DOMParser().parseFromString(decode(bytes), 'text/html');
  for (const node of page.querySelectorAll(DROP)) node.remove();
  let hasImages = false;
  for (const node of page.querySelectorAll('*')) {
    for (const { name } of [...node.attributes]) if (name.startsWith('on') || name === 'srcset' || name === 'ping') node.removeAttribute(name);
    if (node.localName !== 'img') continue;
    const source = URL.parse(node.getAttribute('src') ?? '', url);
    if (source?.protocol === 'data:') continue;
    if (source?.protocol !== 'https:') node.removeAttribute('src');
    else {
      hasImages = true;
      node.setAttribute('src', source.href);
      node.setAttribute('referrerpolicy', 'no-referrer');
    }
  }
  const style = page.createElement('style');
  style.textContent = STYLE;
  const policy = page.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${images ? ' https:' : ''}`;
  page.head.prepend(policy, style);
  return { html: `<!doctype html>${page.documentElement.outerHTML}`, hasImages };
}
