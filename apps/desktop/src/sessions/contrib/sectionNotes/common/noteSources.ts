import type { NoteMaterial, SourcePlace } from 'section-notes';

/** 메모의 자료가 오는 곳. `@`는 이 문서의 서재, `/`는 볼트의 파일. 처음에 외부 소스만 접혀 있다 */
export const NOTE_SOURCES: readonly SourcePlace[] = [
  { id: 'library', title: '라이브러리 소스', isOpen: true, pick: { key: '@', icon: 'library', hint: '라이브러리', menu: '라이브러리에서 추가', search: '라이브러리에서 고르기', list: '라이브러리 자료', nothing: '서재에 맞는 자료가 없습니다', empty: '이 문서의 서재에 등록된 자료가 없습니다' } },
  { id: 'vault', title: '볼트 소스', isOpen: true, pick: { key: '/', icon: 'folder', hint: '볼트 파일 검색', menu: '볼트 파일에서 추가', search: '볼트에서 파일 찾기', list: '볼트 파일', nothing: '맞는 파일이 없습니다' } },
  { id: 'external', title: '외부 소스', isOpen: false },
];
export const sourcePlaceOf = ({ url }: Pick<NoteMaterial, 'url'>, isInLibrary: boolean): string => (url !== null ? 'external' : isInLibrary ? 'library' : 'vault');
