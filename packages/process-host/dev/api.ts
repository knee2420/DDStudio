import { callApi } from 'dev-book';
import { useEffect, useState } from 'react';

export const api = <T,>(method: string, input?: unknown) => callApi<T>('/api/process', method, input);

/** 서버의 상태를 짧은 간격으로 읽는다. 앞의 답이 온 뒤에 다음을 부른다 */
export function usePoll<T>(method: string, intervalMs = 200) {
  const [view, setView] = useState<T>();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const next = async () => {
      const value = await api<T>(method).catch(() => undefined);
      if (stopped) return;
      if (value) setView(value);
      timer = setTimeout(next, intervalMs);
    };
    void next();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [method, intervalMs]);
  return [view, setView] as const;
}
