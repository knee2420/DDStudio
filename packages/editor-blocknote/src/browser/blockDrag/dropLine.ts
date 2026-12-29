import type { DropSpot } from './dropSpot';
import './blockDrag.css';

let line: HTMLElement | null = null;

/** 놓을 자리를 알리는 선. 화면에 하나뿐이다 */
export function showDropLine({ left, top, width, height }: DropSpot['line'], kind: 'block' | 'inline' = 'block'): void {
  line ??= document.body.appendChild(document.createElement('div'));
  line.className = 'dd-drop-line';
  line.dataset['direction'] = width >= height ? 'across' : 'down';
  line.dataset['kind'] = kind;
  Object.assign(line.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
}

export function hideDropLine(): void {
  line?.remove();
  line = null;
}
