import './styles.css';
import type { ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/** 브라우저 테스트에서 스토리북 한 페이지를 연다. 돌려준 함수로 닫는다. */
export function openBook(App: ComponentType, slug: string): () => void {
  window.location.hash = `#/${slug}`;
  const host = document.createElement('div');
  host.style.height = '850px';
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  root.render(<App />);
  return () => {
    root.unmount();
    host.remove();
  };
}
