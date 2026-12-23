import { i18n, type DiffLineAnnotation, type FileContents } from '@pierre/diffs';
import { MultiFileDiff } from '@pierre/diffs/react';
import { useCallback, useLayoutEffect, useMemo } from 'react';
import { ChangeCard } from './ChangeCard';
import { useReview } from './reviewContext';

const lines = (content: unknown) => (typeof content === 'string' ? content.replaceAll('\r\n', '\n') : '');

/** 글자 그대로의 원문을 줄로 견준다. 줄에 이을 수 있는 변경에는 단추를 붙인다 */
export function SourceBody() {
  const { review, state, theme, layout, t } = useReview();
  // 비교 라이브러리의 문구는 페이지에 하나뿐이라 그릴 때 우리 언어로 맞춘다
  useLayoutEffect(
    () => i18n.set({ messages: { unmodifiedLines: t('source.unmodified'), expandAll: t('source.expandAll'), expandLine: t('source.expandLine'), noNewlineAtEndOfFile: t('source.noNewline'), unknownUnmodifiedLines: t('source.more') } }),
    [t],
  );
  const { path } = review.entry;
  const oldFile = useMemo((): FileContents => ({ name: review.entry.oldPath ?? path, contents: lines(review.before) }), [review, path]);
  const newFile = useMemo((): FileContents => ({ name: path, contents: lines(review.after) }), [review, path]);
  const annotations = useMemo(
    () => review.lines.map(({ change, side, line }): DiffLineAnnotation<string> => ({ side: side === 'after' ? 'additions' : 'deletions', lineNumber: line, metadata: change })),
    [review],
  );
  const options = useMemo(
    () => ({ diffStyle: layout, themeType: theme, overflow: 'wrap' as const, disableFileHeader: true, parseDiffOptions: { ignoreWhitespace: state.ignoreWhitespace } }),
    [layout, theme, state.ignoreWhitespace],
  );
  const renderAnnotation = useCallback((annotation: DiffLineAnnotation<string>) => <ChangeCard id={annotation.metadata} />, []);
  return (
    <div className="dd-vc-source">
      <MultiFileDiff<string> oldFile={oldFile} newFile={newFile} options={options} lineAnnotations={annotations} renderAnnotation={renderAnnotation} disableWorkerPool />
    </div>
  );
}
