/** 이보다 짧은 줄은 다른 말 속에 우연히 들어 있을 수 있어, 혼자서는 이미 담았다고 보지 않는다 */
const SURE = 12;
const LINES_PER_PART = 20;
const plain = (text: string) => text.replaceAll(/\]\([^)]*\)/g, '').replaceAll(/[\s*_\\`#>|[\]()~-]/g, '');

/**
 * 화면에 보이는 글 가운데 본문에 담기지 않은 것. 본문만 뽑으면 기사 옆의 목록이나 표가 통째로 빠진다.
 * 우연히 맞을 만큼 짧은 줄은 앞줄을 따른다. 상품 이름이 빠졌으면 그 값도 빠진 것이다
 */
export function restOfPage(markdown: string, text: string): string[] {
  const kept = plain(markdown);
  const parts: string[] = [];
  let part: string[] = [];
  let isCovered = true;
  const close = () => {
    if (part.length > 0) parts.push(part.join('\n'));
    part = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.replaceAll(/\s+/g, ' ').trim();
    const bare = plain(line);
    if (bare === '') {
      close();
      continue;
    }
    const isIn = kept.includes(bare);
    // 없는 줄은 짧아도 확실히 없다. 있는 줄만 우연일 수 있다
    if (!isIn || bare.length >= SURE) isCovered = isIn;
    if (isIn && isCovered) continue;
    part.push(line);
    if (part.length >= LINES_PER_PART) close();
  }
  close();
  return parts;
}
