import type { OpenFormat } from './format';

/** 그림은 한 쪽짜리 스캔본과 같다. 글은 글자를 인식해야 나온다 */
export const openImageFile: OpenFormat = async (bytes) => ({
  describe: async () => ({ title: null, author: null, pages: 1, emptyPages: [1], outline: [] }),
  pieces: async () => [],
  pageImage: async () => bytes,
  close: async () => undefined,
});
