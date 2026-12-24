import 'design-kit/tokens/base.css';
import { startDesktop } from '../../../sessions/sessions.desktop.main';

startDesktop(document.getElementById('root')!).catch((error: unknown) => {
  document.body.textContent = `화면을 열지 못했습니다: ${(error as Error).message}`;
  throw error;
});
