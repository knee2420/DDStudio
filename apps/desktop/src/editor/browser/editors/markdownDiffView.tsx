import '../documentView.css';
import { fitsInline, readFrontmatter, type PropertyValue } from 'editor-blocknote';
import { contribViewExtensions, DocumentDiffView, PropertiesDiffView } from 'editor-blocknote/react';
import { useMemo } from 'react';
import { propertyPanes, textPanes, type TextBody } from 'version-control';
import { useReview } from 'version-control/react';
import type { EditorHost } from '../editorPane';

/** Markdown의 비교를 원래 편집기에 띄운다. 무엇이 달라졌는지는 비교 엔진이, 그리는 것은 편집기가 한다 */
export default function MarkdownDiffView({ body, host }: { body: TextBody; host: EditorHost }) {
  const { review, layout, current, action, setMissing } = useReview();
  const { path } = review.entry;
  const services = useMemo(() => host.services(path), [host, path]);
  const extensions = useMemo(() => contribViewExtensions(services), [services]);
  const panes = useMemo(() => textPanes(body, review.changes, layout, (before, after) => fitsInline(before, after, extensions)), [body, review, layout, extensions]);
  const properties = useMemo(() => {
    // 값은 편집기가 읽는 대로 보여야 날짜와 체크가 원래 칸 그대로 나온다
    const values = { before: readFrontmatter(body.before) ?? {}, after: readFrontmatter(body.after) ?? {} };
    return propertyPanes(body, layout).map((rows) => rows.map((row) => row && { ...row, value: values[row.side][row.name] ?? (row.value as PropertyValue) }));
  }, [body, layout]);
  return (
    <DocumentDiffView
      panes={panes}
      extensions={extensions}
      compareWords={body.inline}
      current={current}
      above={properties.map((rows, index) => <PropertiesDiffView key={index} rows={rows} services={services} current={current} />)}
      onMissing={setMissing}
      paneClassName="app-block-page"
      {...(action && { action })}
    />
  );
}
