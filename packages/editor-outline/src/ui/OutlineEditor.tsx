import './outline.css';
import { useMemo, type ReactNode } from 'react';
import { createOutlineEditorStore, type OutlineEditorStore, type OutlineModel } from '../session';
import { EditorProvider, useOutline, useOutlineDocument } from './context';
import { isTextField } from './dom';
import type { OutlineHost } from './host';
import type { Language } from './messages';
import { OutlineBoard } from './OutlineBoard';
import { OutlineHeader, useLocation } from './OutlineHeader';
import { OutlineTree } from './OutlineTree';
import { handleHistoryKey } from './rowKeys';

export interface OutlineEditorProps {
  model: OutlineModel;
  /** 밖에서 이 화면을 움직일 때(불릿으로 가기, 에이전트의 수정) 넘긴다. 주지 않으면 스스로 만든다. */
  store?: OutlineEditorStore;
  host?: OutlineHost;
  language?: Language;
  /** 파일 이름을 제목으로 쓰는 앱이 넘긴다. 주지 않으면 문서 안의 제목을 쓰고 고친다. */
  title?: string;
  onTitleChange?: (title: string) => void;
  /** 머리 오른쪽에 더할 것 */
  actions?: ReactNode;
}

const NO_HOST: OutlineHost = {};

/** 아웃라인 편집 화면. 높이가 정해진 상자를 가득 채운다. */
export function OutlineEditor({ model, store, host = NO_HOST, language = 'ko', ...header }: OutlineEditorProps) {
  const editor = useMemo(() => store ?? createOutlineEditorStore(model), [store, model]);
  return (
    <EditorProvider model={model} store={editor} host={host} language={language}>
      <Screen model={model} {...header} />
    </EditorProvider>
  );
}

function Screen({ model, title, onTitleChange, actions }: Pick<OutlineEditorProps, 'model' | 'title' | 'onTitleChange' | 'actions'>) {
  const { store } = useOutline();
  const document = useOutlineDocument();
  const { view } = useLocation();
  return (
    // 글자를 쓰는 칸은 스스로 처리한다. 그 밖의 곳(고른 불릿, 단추)에 초점이 있어도 되돌릴 수 있게 한다
    <div className="dd-outline" onKeyDown={(event) => void (!isTextField(event.target) && handleHistoryKey(event, store))}>
      <OutlineHeader title={title ?? document.title} onTitleChange={onTitleChange ?? model.setTitle} actions={actions} />
      {view === 'board' ? <OutlineBoard /> : <OutlineTree />}
    </div>
  );
}
