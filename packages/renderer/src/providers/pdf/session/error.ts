import type { PdfErrorCode } from '../../../contract/pdf';

export class PdfError extends Error {
  override name = 'PdfError';
  readonly code: PdfErrorCode;
  constructor(code: PdfErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.code = code;
  }
}
