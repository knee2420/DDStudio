// 개발 서버에서만 화면에 들어간다 (electron.vite.config.mts의 devOnlyScripts).
import { scan } from 'react-scan';

// 다시 그려지는 컴포넌트를 표시한다. 평소에는 꺼 두고, 화면의 도구 막대에서 켠다.
scan({ enabled: false, showToolbar: false });

// 이 도구의 단추가 오른쪽 아래를 차지하므로 앱의 단추를 그 위로 올린다
const style = document.createElement('style');
style.textContent = '.app-chat-button { bottom: 72px !important; }';
document.head.append(style);
