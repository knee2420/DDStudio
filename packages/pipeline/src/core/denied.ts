import type { Denial } from '../contract/types';

/** 검사가 막았다. 고장이 아니라 정해진 답이므로 `failed`와 따로 다룬다 */
export class DeniedError extends Error {
  override readonly name = 'DeniedError';
  constructor(readonly denial: Denial) {
    super(denial.message ?? denial.code);
  }
}
