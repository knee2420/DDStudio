import type { Editor } from '@tiptap/core';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { DocumentLocation } from '../src/index';
import { contribViewExtensions, DocumentOutline, EditorView, FindReplacePanel, MarkerNotes, PropertiesView, WordCount } from '../src/react';
import { callAgent } from './agent';
import { guideMarkers } from './guide';
import { participant } from './linkDocuments';
import sample from './sample.md?raw';
import { sampleServices } from './sampleServices';

const HOME = 'DDStudio 에디터';

/** 문서와 파일은 메모리에만 있다. 다른 페이지에 다녀와도 남고, 새로고침하면 처음으로 돌아간다 */
const services = sampleServices();
services.documents.set(HOME, sample);

/** 기능 설명을 단다. 처음부터 있던 것이므로 되돌리기로 떼지지 않게 한다 */
function addGuide(editor: Editor): void {
  guideMarkers(editor).forEach((marker) => editor.commands.addMarker(marker));
  yUndoPluginKey.getState(editor.state)!.undoManager.clear();
}

/** 그 제목으로 옮긴다 */
function goToHeading(editor: Editor, heading: string): void {
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'heading' || node.textContent !== heading) return;
    editor.commands.setTextSelection(pos + 1);
    (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView();
  });
}

/** 글 아래 빈 곳을 누르면 새 줄에서 이어 쓴다 */
function continueBelow(editor: Editor, event: MouseEvent): void {
  const { dom } = editor.view;
  if (event.target !== dom || event.clientY <= dom.lastElementChild!.getBoundingClientRect().bottom) return;
  event.preventDefault();
  const { doc } = editor.state;
  const last = doc.lastChild!;
  const chain = editor.chain();
  if (last.type.name !== 'paragraph' || last.content.size > 0) chain.insertContentAt(doc.content.size, { type: 'paragraph' });
  chain.focus('end').run();
}

/** 에디터 체험: 모든 기능을 담은 문서를 화면 가득 띄운다. 문서 링크를 누르면 그 문서가 열린다 */
export function Playground() {
  const [location, setLocation] = useState<DocumentLocation>({ target: HOME });
  return <DocumentScreen key={location.target} location={location} onOpen={setLocation} />;
}

function DocumentScreen({ location, onOpen }: { location: DocumentLocation; onOpen: (location: DocumentLocation) => void }) {
  const name = location.target;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [guide, setGuide] = useState<'side' | 'beside' | 'off'>('side');
  const [suggesting, setSuggesting] = useState(false);
  const current = useRef<Editor | null>(null);
  const [me] = useState(() => participant('나', '#1a7f3c'));
  const [agentHere, setAgentHere] = useState(false);
  const agent = useRef<(() => void) | null>(null);
  useEffect(() => () => agent.current?.(), []);
  const [markdown] = useState(() => services.documents.get(name) ?? '');

  const extensions = useMemo(
    () =>
      contribViewExtensions({
        ...services,
        currentDocument: name,
        openDocument: (next) => {
          const here = next.target === '' || next.target === name;
          if (!here) onOpen(next);
          else if (next.heading && current.current) goToHeading(current.current, next.heading);
        },
      }),
    [name, onOpen],
  );

  const startAgent = () => {
    setAgentHere(true);
    agent.current = callAgent(me, () => {
      agent.current = null;
      setAgentHere(false);
    });
  };

  return (
    <div className="playground">
      <header className="playground-bar">
        {name !== HOME && (
          <button type="button" onClick={() => onOpen({ target: HOME })}>
            ← {HOME}
          </button>
        )}
        <strong>{name}</strong>
        {editor && <WordCount editor={editor} />}
        {name === HOME && (
          <label>
            설명{' '}
            <select value={guide} onChange={(event) => setGuide(event.target.value as typeof guide)}>
              <option value="side">오른쪽에 모으기</option>
              <option value="beside">블록에 붙이기</option>
              <option value="off">숨기기</option>
            </select>
          </label>
        )}
        <label>
          <input
            type="checkbox"
            checked={suggesting}
            disabled={!editor}
            onChange={(event) => {
              setSuggesting(event.target.checked);
              editor?.commands.setSuggesting(event.target.checked);
            }}
          />
          제안 모드
        </label>
        <button type="button" disabled={!editor || agentHere} onClick={startAgent}>
          에이전트 부르기
        </button>
      </header>
      {editor && <FindReplacePanel editor={editor} />}
      <div className="playground-page" onMouseDown={(event) => editor && continueBelow(editor, event)}>
        {editor && <PropertiesView editor={editor} />}
        <EditorView
          markdown={markdown}
          extensions={extensions}
          collaboration={me}
          onChange={(next) => void services.writeDocument?.(name, next)}
          onReady={(ready) => {
            current.current = ready;
            setEditor(ready);
            if (name === HOME) addGuide(ready);
            if (location.heading) goToHeading(ready, location.heading);
          }}
        />
      </div>
      {editor && name === HOME && guide !== 'off' && <MarkerNotes editor={editor} placement={guide} />}
      {editor && <DocumentOutline editor={editor} />}
    </div>
  );
}
