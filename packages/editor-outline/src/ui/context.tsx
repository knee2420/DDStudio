import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { Button } from 'design-kit/core/inputs/button';
import { createContext, useCallback, useContext, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { OutlineDocument, OutlineNode } from '../core';
import type { OutlineEditorState, OutlineEditorStore, OutlineModel } from '../session';
import type { OutlineHost } from './host';
import { translateFor, type Language, type Translate } from './messages';

interface EditorContextValue {
  model: OutlineModel;
  store: OutlineEditorStore;
  host: OutlineHost;
  t: Translate;
  /** 되돌리기 어려워 보이는 일을 하기 전에 묻는다. */
  confirm: (message: string) => Promise<boolean>;
}

const EditorContext = createContext<EditorContextValue | null>(null);

export function useOutline(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error('OutlineEditor 안에서만 쓸 수 있습니다.');
  return value;
}

/** 편집 상태의 일부를 구독한다. 이벤트 안에서는 구독하지 말고 `store.getState()` 를 읽는다. */
export function useEditorState<T>(selector: (state: OutlineEditorState) => T): T {
  return useStore(useOutline().store, selector);
}

export function useOutlineDocument(): OutlineDocument {
  const { model } = useOutline();
  return useSyncExternalStore(model.subscribe, model.getDocument);
}

export const useRoots = (): OutlineNode[] => useOutlineDocument().rootNodes;

interface Question {
  message: string;
  answer: (yes: boolean) => void;
}

interface EditorProviderProps {
  model: OutlineModel;
  store: OutlineEditorStore;
  host: OutlineHost;
  language: Language;
  children: ReactNode;
}

export function EditorProvider({ model, store, host, language, children }: EditorProviderProps) {
  const [question, setQuestion] = useState<Question | null>(null);
  const pending = useRef<Question | null>(null);
  const t = translateFor(language);

  const confirm = useCallback(
    (message: string) =>
      new Promise<boolean>((answer) => {
        pending.current?.answer(false);
        pending.current = { message, answer };
        setQuestion(pending.current);
      }),
    []
  );
  const answer = (yes: boolean) => {
    pending.current?.answer(yes);
    pending.current = null;
    setQuestion(null);
  };

  const value = useMemo(() => ({ model, store, host, t, confirm }), [model, store, host, t, confirm]);
  return (
    <EditorContext.Provider value={value}>
      {children}
      <AlertDialog open={question !== null} onOpenChange={(open) => !open && answer(false)}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Viewport>
            <AlertDialog.Popup data-outline-overlay>
              <AlertDialog.Title>{question?.message}</AlertDialog.Title>
              <AlertDialog.Description>{t('deleteHint')}</AlertDialog.Description>
              <AlertDialog.Footer>
                <Button variant="outline" onClick={() => answer(false)}>{t('cancel')}</Button>
                <Button variant="danger" onClick={() => answer(true)}>{t('delete')}</Button>
              </AlertDialog.Footer>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog>
    </EditorContext.Provider>
  );
}
