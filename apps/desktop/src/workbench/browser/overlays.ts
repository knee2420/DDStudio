import type { ComponentType } from 'react';

/** 틀 위에 떠 있는 것. 명령 팔레트나 물음 창 */
const overlays: { id: string; component: ComponentType }[] = [];
export const registerOverlay = (overlay: { id: string; component: ComponentType }): void => void overlays.push(overlay);
export const getOverlays = (): readonly { id: string; component: ComponentType }[] => overlays;
