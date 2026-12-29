import { formatOf, ParseError, parseDocument } from 'document-parsers';
import { AppError } from '../../../ipc/common/appError';
import type { OpenFormat } from './format';
import { openText } from './text';

/** 워드, 엑셀, 파워포인트 들. 글로 바꾼 다음은 글 파일과 같다 */
export const openOfficeFile: OpenFormat = async (bytes, name) => {
  const { title, author, parts } = (() => {
    try {
      return parseDocument(formatOf(name)!, bytes);
    } catch (error) {
      if (!(error instanceof ParseError)) throw error;
      throw new AppError(error.code === 'locked' ? 'locked' : error.code === 'too_large' ? 'too_large' : 'io_error', error.message, { cause: error });
    }
  })();
  // 시트와 슬라이드에는 이름을 제목으로 달아 준다. 이미 제목이 있으면 그대로 둔다
  const text = parts.map(({ name: part, markdown }) => (part !== null && !/^#{1,6} /.test(markdown) ? `# ${part}\n\n${markdown}` : markdown)).join('\n\n');
  const opened = openText(`${text}\n`);
  return { ...opened, describe: async () => ({ ...(await opened.describe()), ...(title !== null && { title }), author }) };
};
