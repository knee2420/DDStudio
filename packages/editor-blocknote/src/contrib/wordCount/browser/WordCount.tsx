import { useEditorState } from '@blocknote/react';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { useEffect, useMemo, useRef, useState } from 'react';
import { message } from '../../../browser/messages';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { countCharacters } from '../common/CharacterCount';
import './wordCount.css';

interface Counts {
  words: number;
  characters: number;
  withoutSpaces: number;
}

interface CountTarget {
  doc: ProseMirrorNode;
  from: number;
  to: number;
}

const docCountCache = new WeakMap<ProseMirrorNode, Counts>();

function countNode(editor: DocumentEditor, node: ProseMirrorNode): Counts {
  const { characterCount } = editor._tiptapEditor.storage;
  return {
    words: characterCount.words({ node }),
    characters: characterCount.characters({ node }),
    withoutSpaces: countCharacters(node.textContent.replace(/\s/g, '')),
  };
}

function countDocument(editor: DocumentEditor, doc: ProseMirrorNode): Counts {
  let cached = docCountCache.get(doc);
  if (!cached) {
    cached = countNode(editor, doc);
    docCountCache.set(doc, cached);
  }
  return cached;
}

const sameTarget = (a: CountTarget, b: CountTarget | null): boolean => b !== null && a.doc === b.doc && a.from === b.from && a.to === b.to;

const currentTarget = (editor: DocumentEditor): CountTarget => {
  const { doc, selection } = editor.state;
  return selection.empty ? { doc, from: 0, to: 0 } : { doc, from: selection.from, to: selection.to };
};

/** 단어 수와 글자 수. 글자를 골랐으면 고른 부분만 센다. 앱이 원하는 자리에 놓는다 */
export function WordCount({ editor }: { editor: DocumentEditor }) {
  const { services } = editor;
  const dragging = useRef(false);
  const pending = useRef(false);
  const lastTarget = useRef<CountTarget | null>(null);
  const [flush, setFlush] = useState(0);

  // 마우스 드래그 중에는 매 픽셀마다 doc.cut과 grapheme 분절을 돌리지 않고, 손을 뗄 때 한 번 계산한다
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 0) dragging.current = true;
    };
    const onRelease = () => {
      if (!dragging.current) return;
      dragging.current = false;
      if (!pending.current) return;
      pending.current = false;
      setFlush((count) => count + 1);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', onRelease, true);
    window.addEventListener('pointercancel', onRelease, true);
    window.addEventListener('blur', onRelease);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onRelease, true);
      window.removeEventListener('pointercancel', onRelease, true);
      window.removeEventListener('blur', onRelease);
    };
  }, []);

  const observed = useEditorState({
    editor,
    selector: () => {
      if (dragging.current && lastTarget.current) {
        pending.current = true;
        return lastTarget.current;
      }
      const next = currentTarget(editor);
      lastTarget.current = next;
      return next;
    },
    equalityFn: sameTarget,
  });

  const { words, characters, withoutSpaces } = useMemo(() => {
    const target = dragging.current ? observed : currentTarget(editor);
    lastTarget.current = target;
    return target.from === target.to ? countDocument(editor, target.doc) : countNode(editor, target.doc.cut(target.from, target.to));
  }, [editor, observed, flush]);

  return (
    <div className="dd-word-count">
      <span>{`${words} ${message(services, 'count.words')}`}</span>
      <span>{`${characters} ${message(services, 'count.characters')} (${message(services, 'count.withoutSpaces')} ${withoutSpaces})`}</span>
    </div>
  );
}
