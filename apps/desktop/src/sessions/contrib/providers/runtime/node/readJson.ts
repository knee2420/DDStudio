import type { z } from 'zod';
import { AppError } from '../../../../../platform/ipc/common/appError';

/** 서버에 묻고 모양을 확인한다. 키는 머리글에만 싣는다. 주소에 실으면 기록에 남는다 */
export async function readJson<T>(url: string, schema: z.ZodType<T>, { signal, headers, onHeaders }: { signal: AbortSignal; headers: Record<string, string>; onHeaders?: (headers: Headers) => void }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal, headers, redirect: 'error' });
  } catch (error) {
    if (signal.aborted) throw new AppError('cancelled', '취소했습니다');
    throw new AppError('io_error', '서버에 닿지 못했습니다', { cause: error, retryable: true, hint: '주소와 인터넷을 확인해 주세요' });
  }
  if ([400, 401, 403].includes(response.status)) throw new AppError('needs_login', `서버가 키를 받아들이지 않았습니다 (${response.status})`);
  if (!response.ok) throw new AppError('io_error', `서버가 답하지 못했습니다 (${response.status})`, { retryable: response.status >= 500 || response.status === 429 });
  onHeaders?.(response.headers);
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new AppError('invalid', '서버의 답이 정해진 모양이 아닙니다', { hint: '주소가 맞는지 확인해 주세요' });
  return parsed.data;
}
