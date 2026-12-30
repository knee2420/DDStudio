// 앱이 자료가 오는 곳을 정하는 본보기
import type { NoteMaterial, SourcePlace } from '../src/index';

export const PLACES: readonly SourcePlace[] = [
  { id: 'library', title: '라이브러리 소스', isOpen: true, pick: { key: '@', icon: 'library', hint: '라이브러리', menu: '라이브러리에서 추가', search: '라이브러리에서 고르기', list: '라이브러리 자료', nothing: '서재에 맞는 자료가 없습니다', empty: '서재가 비어 있습니다' } },
  { id: 'vault', title: '볼트 소스', isOpen: true, pick: { key: '/', icon: 'folder', hint: '볼트 파일 검색', menu: '볼트 파일에서 추가', search: '볼트에서 파일 찾기', list: '볼트 파일', nothing: '맞는 파일이 없습니다' } },
  { id: 'external', title: '외부 소스', isOpen: false },
];
export const placeOf = ({ url }: NoteMaterial, isOwn: boolean): string => (url !== null ? 'external' : isOwn ? 'library' : 'vault');
