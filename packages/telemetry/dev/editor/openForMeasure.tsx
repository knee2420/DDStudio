import type { DocumentEditor, Measure } from 'editor-blocknote';
import { contribViewExtensions } from 'editor-blocknote/react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { untilPainted } from '../../src/browser';
import type { Measurement, Measures, Telemetry } from '../../src/index';
import { Surface } from './Surface';

export interface OpenRequest {
  box: HTMLElement;
  markdown: string;
  withPanels: boolean;
  attributes: Readonly<Record<string, unknown>>;
}

export interface OpenedEditor {
  editor: DocumentEditor;
  /** 커서 자리에 한 글자를 넣고 화면에 보일 때까지 잰다. 자판과 한글 조합에 드는 시간은 들지 않는다 */
  type(text: string, attributes?: Readonly<Record<string, unknown>>): Promise<void>;
  /** 커서만 옮긴다 */
  move(attributes?: Readonly<Record<string, unknown>>): Promise<void>;
  close(): void;
}

/** 편집기를 열며 잰다. 편집기가 재 달라고 하는 일은 지금 재고 있는 것의 안에 놓는다 */
export async function openForMeasure(telemetry: Telemetry, { box, markdown, withPanels, attributes }: OpenRequest): Promise<OpenedEditor> {
  let here: Measures = telemetry;
  /** 지금 하고 있는 일. React가 그린 횟수에 함께 적는다 */
  let doing: Readonly<Record<string, unknown>> = { ...attributes, during: 'document.open' };
  const inside = <T,>(measurement: Measurement, work: () => T): T => {
    const before = here;
    here = measurement;
    try {
      return work();
    } finally {
      here = before;
    }
  };
  const measure: Measure = (name, work) => here.measure(name, (measurement) => inside(measurement, work));
  let editor: DocumentEditor | undefined;
  let root: Root | undefined;

  try {
    await telemetry.measure('document.open', { parent: null, attributes }, (opening) =>
      new Promise<void>((resolve, reject) => {
        root = createRoot(box, { onUncaughtError: reject });
        const render = opening.start('react.render');
        let panels: Measurement | undefined;
        let isReady = false;
        // 구간이 빈틈없이 이어져야 몫을 셀 수 있다: 처음 그리기 → 준비된 뒤 다시 그리기 → 화면에 보이기
        const onReady = () => {
          isReady = true;
          render.end();
          panels?.end();
          opening.measure('screen.paint', untilPainted).then(resolve, reject);
        };
        inside(render, () =>
          flushSync(() =>
            root!.render(
              <Surface
                markdown={markdown}
                // 앱처럼 문서마다 기능 목록을 새로 만든다. 다시 쓰면 변환기를 만드는 시간이 빠진다
                extensions={contribViewExtensions()}
                withPanels={withPanels}
                measure={measure}
                onEditor={(ready) => (editor = ready)}
                onReady={onReady}
                onRender={(part, phase, ms) => telemetry.metric('react.commit', ms, 'ms', { ...doing, part, phase })}
              />,
            ),
          ),
        );
        if (isReady) return;
        render.end();
        panels = opening.start('react.ready');
      }),
    );
  } catch (error) {
    root?.unmount();
    throw error;
  }
  if (!editor) throw new Error('편집기가 열리지 않았습니다');
  const opened = editor;

  // Tiptap의 두 이벤트 사이에서 화면의 글을 바꾼다
  const tiptap = opened._tiptapEditor;
  let update: Measurement | undefined;
  tiptap.on('beforeTransaction', () => (update = here === telemetry ? undefined : here.start('editor.update')));
  tiptap.on('transaction', () => update?.end());

  const edit = (name: string, given: Readonly<Record<string, unknown>>, work: () => void) =>
    telemetry.measure(name, { parent: null, attributes: { ...attributes, ...given } }, async (editing) => {
      doing = { ...attributes, ...given, during: name };
      editing.measure('editor.dispatch', (dispatch) => inside(dispatch, work));
      editing.measure('react.render', () => flushSync(() => {}));
      await editing.measure('screen.paint', untilPainted);
    });
  return {
    editor: opened,
    type: (text, given = {}) => edit('edit.type', given, () => opened.view.dispatch(opened.state.tr.insertText(text))),
    move: (given = {}) => edit('edit.move', given, () => void opened.commands.setTextSelection(opened.state.selection.from - 1)),
    close: () => root?.unmount(),
  };
}

/** 가운데쯤의 문단 끝에 커서를 둔다 */
export function placeCursor(editor: DocumentEditor): void {
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'paragraph' && node.content.size > 0 && (at === 0 || pos < editor.state.doc.content.size / 2)) at = pos + 1 + node.content.size;
  });
  editor.commands.setTextSelection(at);
}

/** BlockNote의 블록 수. 목록의 줄도 하나씩 센다 */
export function countBlocks(editor: DocumentEditor): number {
  let count = 0;
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'blockContainer') count += 1;
  });
  return count;
}
