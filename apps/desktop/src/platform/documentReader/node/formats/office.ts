import { formatOf, parseDocument } from 'document-parsers';
import { withParseErrors } from '../parsing';
import type { OpenFormat } from './format';
import { openText } from './text';

/** 워드, 엑셀, 파워포인트 들. 글로 바꾼 다음은 글 파일과 같다 */
export const openOfficeFile: OpenFormat = async (bytes, name) => {
  const { title, author, parts } = withParseErrors(() => parseDocument(formatOf(name)!, bytes, { name }));
  // 시트와 슬라이드에는 이름을 제목으로 달아 준다. 이미 제목이 있으면 그대로 둔다
  const text = parts.map(({ name: part, markdown }) => (part !== null && !/^#{1,6} /.test(markdown) ? `# ${part}\n\n${markdown}` : markdown)).join('\n\n');
  const opened = openText(`${text}\n`);
  return { ...opened, describe: async () => ({ ...(await opened.describe()), ...(title !== null && { title }), author }) };
};
