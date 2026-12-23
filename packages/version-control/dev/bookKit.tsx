import { EditorView, contribViewExtensions } from 'editor-blocknote/react';
import { useSyncExternalStore } from 'react';

const services = { resolveFile: (path: string) => path };

/** 검토 화면이 문서를 그릴 때 쓰는 읽기 전용 편집기. 앱도 이렇게 넣어 준다 */
export const renderMarkdown = (markdown: string) => <EditorView markdown={markdown} editable={false} extensions={contribViewExtensions(services)} />;

const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
};
/** 스토리북 위쪽 단추로 고른 밝기 */
export const useBookTheme = () => useSyncExternalStore(subscribe, () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'));
