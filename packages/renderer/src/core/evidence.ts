import type { Evidence, PageRegion } from '../contract/pdf';
import type { Region, RenderMarker } from '../contract/types';

function boxOf(regions: readonly Region[]): Region {
  const x = Math.min(...regions.map((r) => r.x));
  const y = Math.min(...regions.map((r) => r.y));
  return { x, y, width: Math.max(...regions.map((r) => r.x + r.width)) - x, height: Math.max(...regions.map((r) => r.y + r.height)) - y };
}

/** 근거가 시작하는 쪽과, 그 쪽에서 근거를 감싸는 자리 */
export function firstPlace(parts: readonly PageRegion[]): PageRegion | null {
  const page = parts[0]?.page;
  return page === undefined ? null : { page, region: boxOf(parts.filter((part) => part.page === page).map((part) => part.region)) };
}

/** 근거를 화면 표시로 바꾼다. 줄마다 하나씩이고 group이 모두 같다 */
export function evidenceMarkers(id: string, evidence: Evidence, look: Pick<RenderMarker, 'kind' | 'label'> = { kind: 'evidence' }): RenderMarker[] {
  const pages = new Set(evidence.parts.map((part) => part.page));
  return evidence.parts.map((part, index) => {
    const next = evidence.parts[index + 1];
    return { ...look, id: `${id}#${index}`, group: id, ...part, ...(pages.size > 1 && next && next.page !== part.page ? { continuesOn: next.page } : {}) };
  });
}

/** 두 자리가 겹치는 정도. 0이면 안 겹치고 1이면 작은 쪽이 다 들어간다 */
export function overlap(a: Region, b: Region): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const smaller = Math.min(a.width * a.height, b.width * b.height);
  return width <= 0 || height <= 0 || smaller <= 0 ? 0 : (width * height) / smaller;
}

const milli = (value: number) => Math.round(value * 1000);

/** 문서에 적는 인용 글. bbox는 세로 먼저, 0~1000 */
export function toEvidenceTag(target: string, evidence: Evidence): string {
  const place = firstPlace(evidence.parts);
  const { x, y, width, height } = place?.region ?? { x: 0, y: 0, width: 0, height: 0 };
  const anchor = place ? ` #p${place.page} #bbox(${[y, x, y + height, x + width].map(milli).join(',')})` : '';
  return `<<resource: ${target}${anchor} | ${evidence.quote.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()}>>`;
}

/** 인용 글을 읽는다. 자리는 감싸는 네모 하나뿐이라, 줄별 자리는 locate로 다시 찾는다 */
export function parseEvidenceTag(tag: string): { target: string; page: number | null; evidence: Evidence } | null {
  const found = /^<<(?:resource|cite):\s*(.+?)(?:\s+#p(\d+))?(?:\s+#bbox\((\d+),\s*(\d+),\s*(\d+),\s*(\d+)\))?\s*\\?\|\s*(.*?)\s*>>$/s.exec(tag.trim());
  if (!found) return null;
  const page = found[2] ? Number(found[2]) : null;
  const [top, left, bottom, right] = found.slice(3, 7).map((value) => Number(value) / 1000) as [number, number, number, number];
  const parts = page && found[3] ? [{ page, region: { x: left, y: top, width: right - left, height: bottom - top } }] : [];
  return { target: found[1]!, page, evidence: { quote: found[7]!, parts } };
}
