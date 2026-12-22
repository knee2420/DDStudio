import type { Marker } from '../common/markerTypes';

/**
 * 대상과, 대상에 딸린 것(번호, 설명, 카드)을 잇는 이름 (CSS anchor positioning).
 * 자리는 브라우저가 배치할 때 맞춘다. 우리는 좌표를 재지 않는다
 */
export const markerAnchor = (id: string): string => CSS.escape(`--dd-marker-${id}`);

/** 번호에 마우스를 올리면 보이는 글 */
export const markerSummary = ({ title, text }: Marker): string => [title, text].filter(Boolean).join('\n');
