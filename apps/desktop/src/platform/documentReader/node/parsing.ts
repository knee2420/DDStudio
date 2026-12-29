import { ParseError } from 'document-parsers';
import { AppError } from '../../ipc/common/appError';

/** document-parsers의 실패를 앱의 실패로 */
export function withParseErrors<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (!(error instanceof ParseError)) throw error;
    throw new AppError(error.code === 'locked' || error.code === 'too_large' ? error.code : 'io_error', error.message, { cause: error });
  }
}
