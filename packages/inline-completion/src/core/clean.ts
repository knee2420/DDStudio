import type { CompletionPlace } from '../contract/types';

/** 되풀이로 칠 만한 길이. 짧은 말은 우연히 겹친다 */
const MIN_REPEAT = 4;

/** `text`의 앞부분이 `written`의 끝을 되풀이한 만큼 */
function repeatedHead(written: string, text: string): number {
  for (let size = Math.min(written.length, text.length); size >= MIN_REPEAT; size -= 1) if (written.endsWith(text.slice(0, size))) return size;
  return 0;
}
/** `text`의 끝부분이 뒤의 글과 겹친 만큼 */
function repeatedTail(following: string, text: string): number {
  for (let size = Math.min(following.length, text.length); size >= MIN_REPEAT; size -= 1) if (following.startsWith(text.slice(-size))) return size;
  return 0;
}

/** 모델의 답에서 문서에 넣을 글만 남긴다 */
export function cleanCompletion(answer: string, { blockBefore, blockAfter }: Pick<CompletionPlace, 'blockBefore' | 'blockAfter'>): string {
  let text = answer.replace(/\r\n/g, '\n');
  const fenced = /^\s*```[^\n]*\n([\s\S]*?)\n?```\s*$/.exec(text);
  if (fenced) text = fenced[1]!;
  text = text.replace(/^\n+/, '').trimEnd();
  const quoted = /^\s*(["“”])([\s\S]+)(["“”])$/.exec(text);
  if (quoted && !/["“”]/.test(quoted[2]!)) text = quoted[2]!;
  // 앞의 빈칸은 되풀이를 가릴 때 뺐다가, 이어 붙일 때 다시 맞춘다
  const bare = text.trimStart();
  const head = repeatedHead(blockBefore.trimEnd(), bare);
  if (head > 0) text = bare.slice(head);
  text = text.slice(0, text.length - repeatedTail(blockAfter.trimStart(), text)).trimEnd();
  if (text.trim() === '') return '';
  if (blockBefore === '' || /\s$/.test(blockBefore)) return text.trimStart();
  // 문장이 끝난 뒤에 붙여 쓴 답은 한 칸 띄운다. 낱말 가운데인지는 모델이 정한 대로 둔다
  return /[.!?。…)\]]$/.test(blockBefore) && !/^\s/.test(text) ? ` ${text}` : text;
}
