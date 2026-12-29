import { createOutlineEditorStore, createOutlineModel, parseOutline, serializeOutline } from 'editor-outline';
import { OutlineEditor as OutlineView } from 'editor-outline/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { baseName, withoutExtension } from '../../../base/common/path';
import type { EditorPaneProps } from '../editorPane';
import TextEditor from './textEditor';

/** 아웃라인. 읽을 수 없으면 글자 그대로 보여 고칠 수 있게 한다 */
export default function OutlineEditor(props: EditorPaneProps) {
  const { model } = props;
  const [broken, setBroken] = useState(() => !parseOutline(model.text).success);
  useEffect(() => {
    const subscription = model.onDidChange(({ text }) => setBroken(!parseOutline(text).success));
    return () => subscription.dispose();
  }, [model]);
  if (!broken) return <Outline {...props} />;
  return (
    <div className="app-fill">
      <p className="app-notice" role="alert">아웃라인으로 읽을 수 없어 글자 그대로 보입니다. 고치면 다시 아웃라인으로 바뀝니다.</p>
      <TextEditor {...props} />
    </div>
  );
}

function Outline({ model, editable, host, rootId = null, fileDisplay = 'small', onReady, onLayout }: EditorPaneProps) {
  const title = withoutExtension(baseName(model.uri));
  const view = useRef({}).current;
  // 이름을 못 바꾸면 제목 칸을 원래대로 다시 그린다
  const [attempt, setAttempt] = useState(0);
  const [outline] = useState(() => {
    const parsed = parseOutline(model.text, title);
    if (!parsed.success) throw new Error('읽을 수 있는지 먼저 봅니다');
    return createOutlineModel(parsed.document);
  });
  const store = useMemo(() => createOutlineEditorStore(outline), [outline]);
  useEffect(() => {
    if (rootId !== null) store.getState().setZoom(rootId);
  }, [store, rootId]);

  useEffect(() => {
    // 바깥의 글을 넣는 동안에는 고친 것으로 치지 않는다
    let receiving = false;
    const stop = outline.subscribe(() => {
      requestAnimationFrame(onLayout);
      if (!receiving) model.setText(serializeOutline(outline.getDocument()), { origin: 'person', view });
    });
    const subscription = model.onDidChange((change) => {
      if (change.view === view) return;
      const parsed = parseOutline(change.text, title);
      if (!parsed.success) return;
      receiving = true;
      outline.replace(parsed.document);
      receiving = false;
    });
    onReady({ focus: () => document.querySelector<HTMLElement>('.dd-outline [contenteditable]')?.focus() });
    requestAnimationFrame(onLayout);
    return () => {
      stop();
      subscription.dispose();
      onReady(null);
    };
  }, [model, outline, title, view, onReady, onLayout]);

  const outlineHost = useMemo(
    () => ({
      openLink: (target: string) => host.openLink(target, model.uri),
      findLinks: (query: string) => host.findLinks(query),
      copyNodeLink: (nodeId: string) => host.copyAddress(model.uri, nodeId),
      files: {
        display: { image: fileDisplay, pdf: fileDisplay },
        resolveUrl: (target: string) => host.fileUrl(target, model.uri),
        open: (target: string) => host.openLink(target, model.uri),
        // 표지는 화면 배율을 헤아려 또렷하게 받는다
        thumbnail: (target: string, width: number) => host.cover(target, model.uri, Math.round(width * devicePixelRatio)),
        pick: async () => null,
        importFiles: (files: File[]) => host.saveFiles(files, model.uri),
      },
    }),
    [host, model, fileDisplay],
  );
  return (
    <div className="app-outline-editor" inert={!editable || undefined}>
      <OutlineView model={outline} store={store} host={outlineHost} key={attempt} title={title} onTitleChange={(next) => void host.rename(model.uri, next).then((done) => done || setAttempt((count) => count + 1))} />
    </div>
  );
}
