import { Spinner } from 'design-kit/core/display/spinner';
import { lazy, Suspense } from 'react';
import type { OutlineBody, TextBody } from 'version-control';
import type { FormatView } from 'version-control/react';
import type { EditorHost } from './editorPane';

const MarkdownDiffView = lazy(() => import('./editors/markdownDiffView'));
const OutlineDiffView = lazy(() => import('./editors/outlineDiffView'));
const waiting = <div className="app-empty"><Spinner label="문서 여는 중" /></div>;

/** 비교 화면에 끼울 편집기. 글자 편집기로 여는 형식(CSV, JSON, 코드)은 넣지 않아 원문으로 견준다 */
export function diffViews(host: EditorHost): readonly FormatView[] {
  const markdown: FormatView<TextBody> = { id: 'document', Body: ({ body }) => <Suspense fallback={waiting}><MarkdownDiffView body={body} host={host} /></Suspense> };
  const outline: FormatView<OutlineBody> = { id: 'outline', Body: ({ body }) => <Suspense fallback={waiting}><OutlineDiffView body={body} host={host} /></Suspense> };
  return [markdown as FormatView, outline as FormatView];
}
