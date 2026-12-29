import { useCallback, useSyncExternalStore } from 'react';
import type { ITextModel } from '../common/textModel';

/** 문서의 글. 바뀌면 다시 그린다 */
export function useModelText(model: ITextModel): string {
  const subscribe = useCallback((changed: () => void) => {
    const subscription = model.onDidChange(changed);
    return () => subscription.dispose();
  }, [model]);
  return useSyncExternalStore(subscribe, () => model.text);
}
