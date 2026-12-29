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

/** 센 문단. 고치지 않은 문단은 같은 객체로 남으므로 고친 문단만 다시 센다 */
const counted = new WeakMap<ProseMirrorNode, Counts>();

function countNode(editor: DocumentEditor, node: ProseMirrorNode): Counts {
  const { characterCount } = editor._tiptapEditor.storage;
  return {
    words: characterCount.words({ node }),
    characters: characterCount.characters({ node }),
    withoutSpaces: countCharacters(node.textContent.replace(/\s/g, '')),
  };
}

function countDocument(editor: DocumentEditor, doc: ProseMirrorNode): Counts {
  const known = counted.get(doc);
  if (known) return known;
  const total: Counts = { words: 0, characters: 0, withoutSpaces: 0 };
  const add = ({ words, characters, withoutSpaces }: Counts) => {
    total.words += words;
    total.characters += characters;
    total.withoutSpaces += withoutSpaces;
  };
  doc.descendants((node) => {
    if (node.isTextblock) {
      let own = counted.get(node);
      if (!own) counted.set(node, (own = countNode(editor, node)));
      add(own);
      return false;
    }
    // 그림처럼 글이 없는 블록은 한 글자로 센다
    if (node.isLeaf) add({ words: 0, characters: 1, withoutSpaces: 0 });
    return true;
  });
  counted.set(doc, total);
  return total;
}

const sameTarget = (a: CountTarget, b: CountTarget | null): boolean => b !== null && a.doc === b.doc && a.from === b.from && a.to === b.to;

const currentTarget = (editor: DocumentEditor, focused: boolean): CountTarget => {
  const { doc, selection } = editor.state;
  return !focused || selection.empty ? { doc, from: 0, to: 0 } : { doc, from: selection.from, to: selection.to };
};

/** 단어 수와 글자 수. 초점이 있는 상태에서 글자를 골랐으면 고른 부분만 센다. 앱이 원하는 자리에 놓는다 */
export function WordCount({ editor }: { editor: DocumentEditor }) {
  const { services } = editor;
  const dragging = useRef(false);
  const pending = useRef(false);
  const lastTarget = useRef<CountTarget | null>(null);
  const [focused, setFocused] = useState(() => editor.view.hasFocus());
  const [flush, setFlush] = useState(0);

  useEffect(() => {
    const tiptap = editor._tiptapEditor;
    const onFocus = () => setFocused(true);
    const onBlur = () => setFocused(false);
    setFocused(editor.view.hasFocus());
    tiptap.on('focus', onFocus);
    tiptap.on('blur', onBlur);
    return () => {
      tiptap.off('focus', onFocus);
      tiptap.off('blur', onBlur);
    };
  }, [editor]);

  // 마우스 드래그 중에는 매 픽셀마다 doc.cut과 grapheme 분절을 돌리지 않고, 손을 뗄 때 한 번 계산한다
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      if (!(event.target instanceof Node) || !editor.domElement?.contains(event.target)) return;
      dragging.current = true;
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
  }, [editor]);

  const observed = useEditorState({
    editor,
    selector: () => {
      if (dragging.current && lastTarget.current) {
        pending.current = true;
        return lastTarget.current;
      }
      const next = currentTarget(editor, focused);
      lastTarget.current = next;
      return next;
    },
    equalityFn: sameTarget,
  });

  const target = dragging.current ? observed : currentTarget(editor, focused);
  const isSelection = target.from !== target.to;
  const { words, characters, withoutSpaces } = useMemo(() => {
    lastTarget.current = target;
    return target.from === target.to ? countDocument(editor, target.doc) : countNode(editor, target.doc.cut(target.from, target.to));
  }, [editor, target, flush]);

  const wordsLabel = isSelection
    ? `${message(services, 'count.selected')} ${words} ${message(services, 'count.words')}`
    : `${words} ${message(services, 'count.words')}`;

  return (
    <div className="dd-word-count">
      <span>{wordsLabel}</span>
      <span>{`${characters} ${message(services, 'count.characters')} (${message(services, 'count.withoutSpaces')} ${withoutSpaces})`}</span>
    </div>
  );
}
