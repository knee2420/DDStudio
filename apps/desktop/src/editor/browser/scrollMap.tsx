import { Pressable } from 'design-kit/core/inputs/pressable';
/** 스크롤 옆의 점 하나 */
export interface ScrollMark {
  id: string;
  /** 0부터 1 */
  position: number;
  tone: 'info' | 'success' | 'warning' | 'danger' | 'muted';
  label: string;
  onOpen: () => void;
}

/** 스크롤 옆에 어디쯤 있는지 점으로 보인다. 누르면 그 자리로 간다 */
export function ScrollMap({ label, marks }: { label: string; marks: readonly ScrollMark[] }) {
  if (marks.length === 0) return null;
  return (
    <nav className="app-scroll-map" aria-label={label}>
      {marks.map(({ id, position, tone, label: name, onOpen }) => (
        <Pressable key={id} data-tone={tone} aria-label={name} title={name} style={{ top: `${position * 100}%` }} onClick={onOpen} />
      ))}
    </nav>
  );
}
