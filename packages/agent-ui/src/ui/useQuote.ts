import { useAui } from '@assistant-ui/react';
import { useCallback } from 'react';

/** 글을 입력칸에 인용으로 붙인다. AgentUiProvider 안에서 쓴다 */
export function useQuote(): (text: string) => void {
  const aui = useAui();
  return useCallback((text) => aui.thread().composer().setQuote({ messageId: aui.thread().getState().messages.at(-1)?.id ?? '', text }), [aui]);
}
