import { CharacterCount as TiptapCharacterCount } from '@tiptap/extensions';

const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });

/** 글자 수. 이모지는 한 글자로 센다 */
export const countCharacters = (text: string): number => Array.from(segmenter.segment(text)).length;

/** 단어 수와 글자 수 (Tiptap의 글자 수) */
export const CharacterCount = TiptapCharacterCount.configure({
  textCounter: countCharacters,
  wordCounter: (text) => text.split(/\s+/).filter(Boolean).length,
});
