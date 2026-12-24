import type { Uri } from 'contracts';
import { baseName, withoutExtension } from '../../base/common/path';
import { isMarkdown, isOutline } from './editorRegistry';

const LINK = /\[\[([^\]|#\n]+)|(?:wikilink|documentEmbed|syncedBlock)[^\]\n]*?target="([^"#]+)"|\]\(<?([^()\s>#]+)/g;
const WEB = /^[a-z][a-z\d+.-]*:/i;

function decode(target: string): string {
  try {
    return decodeURI(target.trim());
  } catch {
    return target.trim();
  }
}
/** 글이 잇는 다른 문서. 웹 주소는 뺀다 */
export const linksIn = (text: string): string[] => [...text.matchAll(LINK)].map((match) => decode((match[1] ?? match[2] ?? match[3])!)).filter((target) => !WEB.test(target));
/** 문서는 이름만으로 잇기도 한다. 견줄 때 쓰는 이름 */
export const linkKey = (uri: Uri): string => (isMarkdown(uri) || isOutline(uri) ? withoutExtension(baseName(uri)) : baseName(uri)).toLowerCase();
