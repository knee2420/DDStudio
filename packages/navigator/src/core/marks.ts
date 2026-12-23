/** 이름의 색과 줄 끝의 글자로 항목의 상태를 알린다. 무슨 상태인지는 부르는 쪽이 정한다 */
export interface TreeMark {
  tone: 'success' | 'warning' | 'danger' | 'info';
  /** 줄 끝에 보일 한 글자 */
  letter?: string;
  /** 마우스를 올리거나 화면 낭독기로 들을 설명 */
  label: string;
}

export interface FolderMark {
  /** 안의 표시가 모두 같은 색이면 그 색, 섞였으면 warning */
  tone: TreeMark['tone'];
  count: number;
}

/** 표시를 위 폴더로 올린다. 접힌 폴더 안에 무엇이 있는지 알 수 있다. 트리에 없는(지워진) 항목도 센다 */
export function markFolders(marks: ReadonlyMap<string, TreeMark>, ancestorsOf: (id: string) => readonly string[]): ReadonlyMap<string, FolderMark> {
  const folders = new Map<string, FolderMark>();
  for (const [id, { tone }] of marks) {
    for (const folder of ancestorsOf(id)) {
      const known = folders.get(folder);
      folders.set(folder, { tone: !known || known.tone === tone ? tone : 'warning', count: (known?.count ?? 0) + 1 });
    }
  }
  return folders;
}
