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

/** `dev-book/checks` 로 만든 쪽의 시험을 모두 돌리고 요약과 실패한 것을 돌려준다. */
export async function runChecks(App: ComponentType, slug: string, limitMs = 60_000): Promise<{ summary: string; failures: string[] }> {
  const close = openBook(App, slug);
  try {
    const button = async (name: string) => {
      const find = () => Array.from(document.querySelectorAll('button')).find((el) => el.textContent === name);
      await until(() => find() !== undefined, 10_000);
      find()!.click();
    };
    const summary = () => document.querySelector('[data-testid=summary]')?.textContent ?? '';
    await button('빠르게');
    await button('시험 모두 실행');
    await until(() => {
      const [total, passed, failed] = summary().match(/\d+/g)!.map(Number);
      return passed! + failed! === total;
    }, limitMs);
    return { summary: summary(), failures: Array.from(document.querySelectorAll('.db-checks :is([data-fail], [role=alert])'), (el) => el.textContent) };
  } finally {
    close();
  }
}

async function until(ok: () => boolean, limitMs: number): Promise<void> {
  const deadline = Date.now() + limitMs;
  while (!ok()) {
    if (Date.now() > deadline) throw new Error('시간 안에 끝나지 않았습니다.');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
