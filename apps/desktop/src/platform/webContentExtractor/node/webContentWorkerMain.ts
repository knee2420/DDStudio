import { serveProcess } from 'process-host/worker';
import { CrawlError, extractPage, type PageSource } from 'web-crawler';
import type { ExtractAnswer } from './webContentService';

serveProcess({
  // 실패의 종류가 건너가다 사라지지 않게 값으로 돌려준다
  extract: async (source: PageSource): Promise<ExtractAnswer> => {
    try {
      return { extracted: extractPage(source) };
    } catch (error) {
      if (error instanceof CrawlError) return { failure: { code: error.code, message: error.message } };
      throw error;
    }
  },
});
