import type { Shot, Target } from 'contracts';
import { formatInfo } from '../../../../platform/documentReader/common/documentReader';
import { IImageHostService } from '../../../../platform/images/common/images';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ISourceHostService, targetOf, type SourceRecord } from './sourceHost';

/** 자료의 한 부분을 그림으로 */
export async function captureSource(accessor: ServicesAccessor, record: SourceRecord, anchor: Target['anchor'], width: number, signal: AbortSignal): Promise<Shot> {
  if (!formatInfo(record.info.format)?.can.includes('capture')) throw new AppError('invalid', '글로 된 자료는 그림으로 받을 수 없습니다', { hint: 'source.read로 글을 읽으세요' });
  if (anchor && anchor.kind !== 'page') throw new AppError('invalid', '쪽과 네모로 자리를 적어 주세요');
  const page = anchor?.parts[0]!.page ?? record.range?.from ?? 1;
  const parts = anchor?.parts.filter((part) => part.page === page).map((part) => part.region) ?? [];
  const x = Math.min(...parts.map((region) => region.x));
  const y = Math.min(...parts.map((region) => region.y));
  const region = parts.length === 0 ? undefined : { x, y, width: Math.max(...parts.map((each) => each.x + each.width)) - x, height: Math.max(...parts.map((each) => each.y + each.height)) - y };
  // 작은 자리는 쪽을 크게 그린 다음 잘라야 또렷하다
  const bytes = await accessor.get(ISourceHostService).pageImage(record.info.sourceId, page, region ? width / region.width : width, signal);
  return { ...(await accessor.get(IImageHostService).save(bytes, { ...(region && { region }), width })), target: targetOf(record, page, anchor) };
}
