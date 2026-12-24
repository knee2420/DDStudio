/** 어디서나 겹치지 않는 번호. 앞 글자로 무엇의 번호인지 알아본다 */
export const createId = (prefix: string): string => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;

/** 같은 글이면 늘 같은 짧은 번호 (FNV-1a 64비트) */
export function hashText(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i += 1) hash = BigInt.asUintN(64, (hash ^ BigInt(text.charCodeAt(i))) * 0x100000001b3n);
  return hash.toString(36);
}
