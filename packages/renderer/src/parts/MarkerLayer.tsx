import type { ButtonHTMLAttributes, ComponentType } from 'react';
import type { RenderMarker } from '../contract/types';
import { useMessages } from './messages';
import './parts.css';

const percent = (value: number) => `${value * 100}%`;

interface MarkerLayerProps {
  /** 누르는 칸의 부품. parts는 디자인 부품을 모르므로 쓰는 쪽이 준다 */
  press: ComponentType<Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'title' | 'children' | 'aria-label' | 'aria-current'> & { onClick: () => void }>;
  markers: readonly RenderMarker[];
  /** 강조할 표시의 id나 group */
  active?: string | null;
  onClick?: (marker: RenderMarker) => void;
  onContinue?: (page: number) => void;
}

/** 쪽 위에 겹쳐 놓는다. 부모가 쪽과 같은 크기여야 한다. 원본 파일은 바꾸지 않는다. */
export function MarkerLayer({ press: Press, markers, active, onClick, onContinue }: MarkerLayerProps) {
  const m = useMessages();
  return markers.map((marker) => {
    const { x, y, width, height } = marker.region;
    const isActive = active != null && (marker.id === active || marker.group === active);
    return (
      <div key={marker.id} className="renderer-marker" data-kind={marker.kind} data-tone={marker.tone} data-shape={marker.shape} data-active={isActive || undefined} style={{ left: percent(x), top: percent(y), width: percent(width), height: percent(height) }}>
        <Press aria-label={marker.label ?? m.marker} title={marker.label} aria-current={isActive || undefined} onClick={() => onClick?.(marker)} />
        {marker.continuesOn && <Press className="renderer-continue" onClick={() => onContinue?.(marker.continuesOn!)}>{marker.continuesOn}{m.continues}</Press>}
      </div>
    );
  });
}
