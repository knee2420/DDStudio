import { createReadStream, existsSync } from 'node:fs';
import type { Plugin } from 'vite';

// 글꼴 파일은 저장소에 넣지 않고 이 컴퓨터에 깔린 것을 빌려 쓴다. 앱은 글꼴을 함께 실어 보내야 한다
const PLACES = ['C:/Windows/Fonts/NotoSansKR-VF.ttf', 'C:/Windows/Fonts/malgun.ttf', '/usr/share/fonts/truetype/nanum/NanumGothic.ttf', '/Library/Fonts/NotoSansKR-Regular.ttf'];

/** /korean-font로 한글 글꼴을 준다. 없으면 404 */
export const koreanFont = (): Plugin => ({
  name: 'korean-font',
  configureServer(server) {
    server.middlewares.use('/korean-font', (_request, response) => {
      const file = PLACES.find((place) => existsSync(place));
      response.setHeader('Content-Type', 'font/ttf');
      if (file) return void createReadStream(file).pipe(response);
      response.statusCode = 404;
      response.end();
    });
  },
});
