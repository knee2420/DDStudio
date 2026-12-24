/** 한 칸이 32단계. 그림자와 글자 가장자리의 옅은 색이 흩어지지 않게 한다 */
const STEP = 32;

/** BGRA 바이트에서 많이 쓴 색부터. 가까운 색끼리 묶고, 그 묶음의 평균을 준다 */
export function countColors(pixels: Uint8Array, limit: number): { color: string; share: number }[] {
  const buckets = new Map<number, { count: number; sum: [number, number, number] }>();
  let total = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if (pixels[at + 3]! < 128) continue;
    const rgb = [pixels[at + 2]!, pixels[at + 1]!, pixels[at]!] as const;
    const key = rgb.reduce((code, value) => code * 8 + Math.min(7, Math.floor(value / STEP)), 0);
    const bucket = buckets.get(key) ?? { count: 0, sum: [0, 0, 0] };
    bucket.count += 1;
    rgb.forEach((value, index) => (bucket.sum[index]! += value));
    buckets.set(key, bucket);
    total += 1;
  }
  return [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map(({ count, sum }) => ({ color: `#${sum.map((value) => Math.round(value / count).toString(16).padStart(2, '0')).join('')}`, share: count / total }));
}
