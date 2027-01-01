import 'design-kit/tokens/tokens.css';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices, type SampleServices } from '../dev/sampleServices';
import type { CollaborationSession, DocumentEditor } from '../src/index';
import { contribViewExtensions, EditorView } from '../src/react';

interface OpenOptions {
  services?: SampleServices;
  editable?: boolean;
  collaboration?: CollaborationSession;
  /** 뺄 확장의 이름. 그 기능이 없던 옛 버전을 흉내 낸다 */
  without?: string;
  onChange?: (markdown: string) => void;
  /** 편집기 둘레에 놓는 화면 (찾기, 옆 목차 등) */
  around?: (editor: DocumentEditor) => ReactNode;
}

/** 화면 테스트 도우미: contrib를 모두 켠 편집기를 띄운다. 테스트가 끝나면 스스로 치운다 */
export async function openEditor(markdown: string, { services = sampleServices(), editable, collaboration, without, onChange, around }: OpenOptions = {}) {
  const container = document.body.appendChild(document.createElement('div'));
  const outside = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const outsideRoot = createRoot(outside);
  onTestFinished(() => {
    outsideRoot.unmount();
    root.unmount();
    container.remove();
    outside.remove();
  });

  const extensions = contribViewExtensions(services).filter(({ name }) => name !== without);
  const editor = await new Promise<DocumentEditor>((resolve) => {
    root.render(<EditorView markdown={markdown} extensions={extensions} editable={editable} collaboration={collaboration} onChange={onChange} onReady={resolve} />);
  });
  if (around) outsideRoot.render(around(editor));
  // 노드 화면(React)이 그려질 때까지 기다린다
  await new Promise((resolve) => setTimeout(resolve, 50));

  const find = (text: string) => {
    let from = -1;
    editor.state.doc.descendants((node, pos) => {
      if (from < 0 && node.isText && node.text!.includes(text)) from = pos + node.text!.indexOf(text);
    });
    if (from < 0) throw new Error(`"${text}"가 문서에 없습니다`);
    return { from, to: from + text.length };
  };
  // Tiptap의 focus 명령은 다음 프레임에 초점을 옮긴다. 바로 이어서 누르는 키가 사라지지 않게 먼저 옮긴다
  const selectAt = (position: number | { from: number; to: number }) => {
    editor.view.focus();
    return editor.commands.setTextSelection(position);
  };
  return {
    editor,
    services,
    container,
    /** 지금 저장하면 나올 Markdown */
    markdown: () => editor.getMarkdown(),
    /** 글자를 고른다 */
    select: (text: string) => selectAt(find(text)),
    /** 글자 바로 뒤에 커서를 둔다 */
    cursorAfter: (text: string) => selectAt(find(text).to),
    /** 붙여 넣는다 */
    paste: (data: Record<string, string>, files: File[] = []) => {
      const clipboardData = new DataTransfer();
      Object.entries(data).forEach(([type, value]) => clipboardData.setData(type, value));
      files.forEach((file) => clipboardData.items.add(file));
      editor.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    },
  };
}

/** `/`를 치고 이름이 같은 블록을 고른다 */
export async function chooseBlock(editor: DocumentEditor, name: string): Promise<void> {
  editor.focus();
  await userEvent.keyboard(`/${name}`);
  await userEvent.click(page.getByRole('option', { name: new RegExp(`(^| )${name}( |$)`) }).first());
}

/** 파일 창의 주소 칸에 적는다. button은 그 칸의 단추 이름 */
export async function addUrl(button: string, url: string): Promise<void> {
  await userEvent.click(page.getByRole('tab', { name: '임베드' }));
  await userEvent.fill(page.getByPlaceholder('URL을 입력하세요.'), url);
  await userEvent.click(page.getByRole('button', { name: button }));
}
