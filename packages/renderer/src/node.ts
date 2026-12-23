import { createLocalEngine } from '@embedpdf/engine';
import type { ApprovePdfCommand, PdfSession } from './contract/pdf';
import { createPdfSession } from './providers/pdf/session/commands';
import { PdfError } from './providers/pdf/session/error';
import { addFonts, type PdfFont } from './providers/pdf/session/fonts';
import { pdfTools } from './providers/pdf/session/tools';
import { createDirectWriter } from './providers/pdf/session/writer';

export { pdfTools, PdfError, type PdfFont };

export interface OpenPdfOptions {
  password?: string;
  /** 만든 표시에 적을 작성자 */
  author?: string;
  approve?: ApprovePdfCommand;
}
export interface OpenedPdf extends PdfSession {
  close(): Promise<void>;
}

// Windows용 네이티브 부품(3.9.0)은 문서를 열 때 프로세스를 죽여서 WebAssembly로 고정한다
let engine: ReturnType<typeof createLocalEngine> | undefined;
const getEngine = () => (engine ??= createLocalEngine({ runtime: { prefer: 'wasm' } }));

/** 메모와 양식에 쓸 글꼴. 한글 글꼴을 주지 않으면 한글이 네모로 그려진다 */
export const addPdfFonts = (fonts: readonly PdfFont[]) => addFonts(getEngine().fonts, fonts);

/** 화면 없이 PDF를 연다. 다 쓰면 close를 부른다 */
export async function openPdf(bytes: Uint8Array, { password, author, approve }: OpenPdfOptions = {}): Promise<OpenedPdf> {
  const doc = await getEngine()
    .open({ kind: 'bytes', bytes: bytes.slice() }, author ? { identity: { displayName: author } } : {})
    .catch((error: unknown) => {
      throw new PdfError('broken', 'PDF를 열지 못했습니다', { cause: error });
    });
  if (doc.security.passwordPrompt.state === 'required') {
    try {
      if (password === undefined) throw new Error('비밀번호 없음');
      await doc.security.unlock({ password });
    } catch (error) {
      await doc.close();
      throw new PdfError('password', password === undefined ? '비밀번호가 필요합니다' : '비밀번호가 다릅니다', { cause: error });
    }
  }
  const session = createPdfSession({ doc, writer: createDirectWriter(doc), approve });
  return { run: session.run, close: async () => void (await doc.close()) };
}
