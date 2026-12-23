import { MultiFileDiff } from '@pierre/diffs/react';
import { useMemo } from 'react';

export interface TextDiffViewProps {
  /** 확장자로 문법 강조를 고른다 */
  path: string;
  before: string;
  after: string;
  layout?: 'split' | 'unified';
  theme?: 'light' | 'dark';
}

/** 글 파일 하나의 전과 후를 줄·낱말 단위로 보여 준다. 읽기 전용 */
export function TextDiffView({ path, before, after, layout = 'split', theme = 'light' }: TextDiffViewProps) {
  const oldFile = useMemo(() => ({ name: path, contents: before }), [path, before]);
  const newFile = useMemo(() => ({ name: path, contents: after }), [path, after]);
  const options = useMemo(() => ({ diffStyle: layout, themeType: theme, overflow: 'wrap' as const }), [layout, theme]);
  return <MultiFileDiff oldFile={oldFile} newFile={newFile} options={options} disableWorkerPool />;
}
