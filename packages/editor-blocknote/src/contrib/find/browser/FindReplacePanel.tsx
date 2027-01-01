import { Pressable } from 'design-kit/core/inputs/pressable';
import { useEditorState } from '@blocknote/react';
import { Input } from 'design-kit/core/inputs/input';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { message } from '../../../browser/messages';
import type { MessageKey } from '../../../common/messageKey';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import './findReplacePanel.css';

/** 찾기와 바꾸기 창. 앱이 놓아 두면 편집기에서 Ctrl+F(찾기), Ctrl+H(바꾸기)를 누를 때 보인다 */
export function FindReplacePanel({ editor }: { editor: DocumentEditor }) {
  const { services } = editor;
  const [mode, setMode] = useState<'closed' | 'find' | 'replace'>('closed');
  const [term, setTerm] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { current, total } = useEditorState({
    editor,
    selector: () => {
      const { currentIndex, results } = editor._tiptapEditor.storage.findAndReplace;
      return { current: currentIndex, total: results.length };
    },
    equalityFn: (a, b) => b !== null && a.current === b.current && a.total === b.total,
  });

  const search = (next: string) => {
    setTerm(next);
    // 첫 번째 결과로 바로 간다
    editor.chain().setSearchTerm(next).goToNextResult().run();
  };
  const close = () => {
    setMode('closed');
    editor.commands.clearSearch();
    editor.commands.focus();
  };
  const openByShortcut = (event: KeyboardEvent | ReactKeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || (key !== 'f' && key !== 'h')) return;
    event.preventDefault();
    const { from, to } = editor.state.selection;
    const selected = editor.state.doc.textBetween(from, to, '\n');
    setMode(key === 'f' || !editor.isEditable ? 'find' : 'replace');
    // 고른 글자가 한 줄이면 그것부터 찾는다
    if (event.currentTarget === editor.view.dom && selected && !selected.includes('\n')) search(selected);
    else if (term) editor.commands.setSearchTerm(term);
    requestAnimationFrame(() => input.current?.select());
  };

  const shortcut = useRef(openByShortcut);
  shortcut.current = openByShortcut;
  useEffect(() => {
    const { dom } = editor.view;
    const onKeyDown = (event: KeyboardEvent) => shortcut.current(event);
    dom.addEventListener('keydown', onKeyDown);
    return () => dom.removeEventListener('keydown', onKeyDown);
  }, [editor]);

  if (mode === 'closed') return null;
  const button = (label: MessageKey, run: () => void, icon = message(services, label)) => (
    <Pressable aria-label={message(services, label)} title={message(services, label)} disabled={total === 0} onClick={run}>
      {icon}
    </Pressable>
  );
  return (
    <div
      className="dd-controls dd-find"
      role="search"
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
        else openByShortcut(event);
      }}
    >
      <div>
        <Input variant="plain"
          ref={input}
          autoFocus
          value={term}
          placeholder={message(services, 'find.find')}
          aria-label={message(services, 'find.find')}
          onChange={(event) => search(event.target.value)}
          onKeyDown={(event) => {
            // 한글을 조합하는 중의 Enter는 글자를 끝맺는 것이다
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            if (event.shiftKey) editor.commands.goToPreviousResult();
            else editor.commands.goToNextResult();
          }}
        />
        <span aria-live="polite">{total > 0 ? `${(current ?? 0) + 1}/${total}` : '0/0'}</span>
        {button('find.previous', () => editor.commands.goToPreviousResult(), '↑')}
        {button('find.next', () => editor.commands.goToNextResult(), '↓')}
        <Pressable
          aria-pressed={caseSensitive}
          aria-label={message(services, 'find.caseSensitive')}
          title={message(services, 'find.caseSensitive')}
          onClick={() => {
            setCaseSensitive(!caseSensitive);
            editor.commands.setCaseSensitive(!caseSensitive);
          }}
        >
          Aa
        </Pressable>
        <Pressable aria-label={message(services, 'find.close')} title={message(services, 'find.close')} onClick={close}>
          ×
        </Pressable>
      </div>
      {mode === 'replace' && (
        <div>
          <Input variant="plain"
            value={replacement}
            placeholder={message(services, 'find.replace')}
            aria-label={message(services, 'find.replace')}
            onChange={(event) => {
              setReplacement(event.target.value);
              editor.commands.setReplaceTerm(event.target.value);
            }}
          />
          {button('find.replaceOne', () => editor.commands.replace())}
          {button('find.replaceAll', () => editor.commands.replaceAll())}
        </div>
      )}
    </div>
  );
}
