// 개발 서버에서만 화면에 들어간다 (electron.vite.config.ts의 devOnlyScripts).
import { scan } from 'react-scan';

// 다시 그려지는 컴포넌트를 표시한다. 평소에는 꺼 두고, 화면의 도구 막대에서 켠다.
scan({ enabled: false, showToolbar: true });
