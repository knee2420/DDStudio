import type { FileChangeKind, FileDiffEntry } from '../contract/types';
import { messagesFor, type Language } from './messages';

export interface ChangeMark {
  tone: 'success' | 'warning' | 'danger' | 'info';
  letter: string;
  label: string;
}

const MARKS: Record<FileChangeKind, Omit<ChangeMark, 'label'>> = {
  added: { tone: 'success', letter: 'A' },
  modified: { tone: 'warning', letter: 'M' },
  deleted: { tone: 'danger', letter: 'D' },
  renamed: { tone: 'info', letter: 'R' },
  moved: { tone: 'info', letter: 'R' },
};

/** 바뀐 파일을 파일 트리에 붙일 표시로 바꾼다. 결과를 navigator의 TreeView marks에 그대로 넣는다 */
export function changeMarks(changes: readonly FileDiffEntry[], language: Language = 'ko'): ReadonlyMap<string, ChangeMark> {
  const t = messagesFor(language);
  return new Map(
    changes.map(({ kind, path, oldPath }) => [path, { ...MARKS[kind], label: oldPath ? `${t(`kind.${kind}`)}: ${oldPath}` : t(`kind.${kind}`) }]),
  );
}
