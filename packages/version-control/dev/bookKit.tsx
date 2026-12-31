import { fitsInline, readFrontmatter, type EditorServices, type PropertyValue } from 'editor-blocknote';
import { contribViewExtensions, DocumentDiffView, PropertiesDiffView } from 'editor-blocknote/react';
import { useMemo, useSyncExternalStore } from 'react';
import { propertyPanes, textPanes, type TextBody } from '../src/index';
import { useReview, type FormatView } from '../src/react';

const services: EditorServices = { resolveFile: (path: string) => path };
const extensions = contribViewExtensions(services);

/** 문서를 원래 편집기의 모양으로 견주는 화면. 앱도 이렇게 끼운다 */
function DocumentBody({ body }: { body: TextBody }) {
  const { review, layout, current, action, setMissing } = useReview();
  const panes = useMemo(() => textPanes(body, review.changes, layout, (before, after) => fitsInline(before, after, extensions)), [body, review, layout]);
  const above = useMemo(() => {
    const values = { before: readFrontmatter(body.before) ?? {}, after: readFrontmatter(body.after) ?? {} };
    return propertyPanes(body, layout).map((rows) => rows.map((row) => row && { ...row, value: values[row.side][row.name] ?? (row.value as PropertyValue) }));
  }, [body, layout]);
  return (
    <DocumentDiffView
      panes={panes}
      extensions={extensions}
      compareWords={body.inline}
      current={current}
      above={above.map((rows, index) => <PropertiesDiffView key={index} rows={rows} services={services} current={current} />)}
      onMissing={setMissing}
      {...(action && { action })}
    />
  );
}
export const documentView: FormatView<TextBody> = { id: 'document', Body: DocumentBody };
export const views: readonly FormatView[] = [documentView as FormatView];

const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
};
/** 스토리북 위쪽 단추로 고른 밝기 */
export const useBookTheme = () => useSyncExternalStore(subscribe, () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'));
