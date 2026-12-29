import type { ExportInput } from '../contract/types';
import { prepare } from './prepare';

/** 다른 편집기에서도 읽는 Markdown. 그림은 적힌 이름을 그대로 가리킨다 */
export async function toPlainMarkdown(input: ExportInput): Promise<string> {
  return input.chapters
    .map(({ markdown }) => {
      const { markdown: text, pictures } = prepare(markdown);
      return text.replace(/\(asset:(\d+)\)/g, (_, index: string) => `(<${pictures[Number(index)]!.target}>)`);
    })
    .join('\n');
}
