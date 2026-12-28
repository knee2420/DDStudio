// 개발 서버에서만 화면에 들어간다 (electron.vite.config.mts의 devOnlyScripts).
// React보다 먼저, 그리고 react-scan보다 먼저 실행되어야 한다. 둘 다 같은 React 연결 지점을 쓰기 때문이다.
import { connectToDevTools, initialize } from 'react-devtools-core';

// React DevTools 별도 창(pnpm --filter desktop devtools)과 연결한다.
initialize();
connectToDevTools();
