/** 이름의 색과 줄 끝의 글자로 항목의 상태를 알린다. 무슨 상태인지는 부르는 쪽이 정한다 */
export interface TreeMark {
  tone: 'success' | 'warning' | 'danger' | 'info';
  /** 줄 끝에 보일 한 글자 */
  letter?: string;
  /** 마우스를 올리거나 화면 낭독기로 들을 설명 */
  label: string;
}

/** 줄 왼쪽 가장자리 선과 옅은 배경으로 표시하는 보조 상태. 폴더 점 계산에는 들어가지 않는다 */
export interface TreeEdgeMark {
  tone: 'agent' | 'accent';
  /** 전체 선택(full) vs 하위 일부만 선택(partial) */
  variant?: 'full' | 'partial';
  /** true면 이 폴더 아래의 하위 항목에도 같은 표시를 상속한다 */
  inherit?: boolean;
  pulse?: boolean;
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
