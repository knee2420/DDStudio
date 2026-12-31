import type { OutlineNode } from 'editor-outline';
import { OutlineDiffView as OutlineView, type OutlineDiffRow, type OutlineDiffTone } from 'editor-outline/react';
import { useMemo } from 'react';
import type { OutlineBody, ReviewChange } from 'version-control';
import { useReview } from 'version-control/react';
import type { EditorHost } from '../editorPane';
import { outlineFiles } from './outlineEditor';

const TONES: Record<ReviewChange['kind'], OutlineDiffTone> = { added: 'added', removed: 'removed', moved: 'moved', modified: 'modified', split: 'modified', merged: 'modified', format: 'modified' };

/** 아웃라인의 비교를 원래 줄의 모양으로 띄운다. 무엇이 달라졌는지는 비교 엔진이, 그리는 것은 편집기가 한다 */
export default function OutlineDiffView({ body, host }: { body: OutlineBody; host: EditorHost }) {
  const { review, layout, current, action, actionWidth } = useReview();
  const { path } = review.entry;
  const rows = useMemo(() => {
    const tones = new Map(review.changes.map(({ id, kind }) => [id, TONES[kind]]));
    return body.rows.map(({ before, after, ...row }): OutlineDiffRow => ({
      ...row,
      // 새 파일과 지운 파일은 한쪽이 통째로 비어 있다
      tone: before === null ? 'added' : after === null ? 'removed' : row.change === null ? null : (tones.get(row.change) ?? 'modified'),
      before: before as unknown as OutlineNode | null,
      after: after as unknown as OutlineNode | null,
    }));
  }, [body, review]);
  const outlineHost = useMemo(() => outlineFiles(host, path), [host, path]);
  return <OutlineView layout={layout} rows={rows} compareText={body.inline} current={current} host={outlineHost} actionWidth={actionWidth} {...(body.title && { title: body.title })} {...(action && { action })} />;
}
