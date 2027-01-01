import { Pressable } from 'design-kit/core/inputs/pressable';
import { ChevronDown, ChevronRight, CornerDownRight, ExternalLink, NotebookPen, TriangleAlert } from 'lucide-react';
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import type { CallInfo } from '../core/calls';
import type { Row } from '../core/layout';
import type { Call } from '../core/types';

/** 세로줄 하나만 쓰는 원문도 이름이 읽힐 만큼 */
const LEAST = 340;

interface CallViewProps {
  row: Row;
  item: Call;
  info: CallInfo | undefined;
  width: number;
  /** 이 그림에 없는 세로줄이면 null */
  x: (lane: string) => number | null;
  badge: ReactNode;
  common: HTMLAttributes<HTMLDivElement>;
  place: (top: number) => CSSProperties;
  isPointed: boolean;
  isLifted: boolean;
  /** 자리를 비켜 줄 때 끝 쪽이 더 움직이는 거리 */
  stretch: number;
  onToggle: () => void;
  onOpen: () => void;
}

/** 왜 손보아야 하는지. 괜찮으면 null */
export function troubleOf(info: CallInfo | undefined): string | null {
  if (!info) return null;
  if (!info.file) return '원문을 찾지 못했습니다';
  if (info.isLoop) return '자기를 다시 부르고 있습니다';
  if (info.drift.length > 0) return `원문과 달라졌습니다 : ${info.drift.map(({ field }) => field).join(', ')}`;
  return null;
}

/** 다른 파일의 흐름을 부르는 상자. 그 흐름이 쓰는 세로줄에 걸쳐 그린다 */
export function CallView({ row, item, info, width, x, badge, common, place, isPointed, isLifted, stretch, onToggle, onOpen }: CallViewProps) {
  const isOpen = Boolean(info?.items);
  const edge = 12 + row.depth * 8;
  const spots = (info?.lanes ?? []).flatMap((lane) => x(lane) ?? []);
  const [first, last] = spots.length > 0 && !isOpen ? [Math.min(...spots), Math.max(...spots)] : [edge, width - edge];
  const spread = Math.max(last - first + 172, LEAST);
  const left = isOpen ? edge : Math.min(Math.max((first + last - spread) / 2, edge), Math.max(width - edge - spread, edge));
  const size = Math.min(spread, width - left - edge);
  const box = { left, width: isOpen ? width - edge * 2 : size };
  const trouble = troubleOf(info);
  const name = info?.file?.name ?? item.label;
  const only = item.lines.filter((line) => line.field === 'only');
  const button = { onPointerDown: (event: { stopPropagation: () => void }) => event.stopPropagation(), onDoubleClick: (event: { stopPropagation: () => void }) => event.stopPropagation() };
  return (
    <>
      <div
        className="dd-seq-box dd-seq-call-box"
        data-open={isOpen || undefined}
        data-trouble={trouble ? '' : undefined}
        data-pointed={isPointed || undefined}
        data-lifted={isLifted || undefined}
        style={{ ...place(row.y + 4), ...box, height: (row.boxHeight ?? row.height) - 8 + stretch }}
      />
      <div {...common} className="dd-seq-row dd-seq-call" style={{ ...place(row.y), height: row.height }}>
        <div className="dd-seq-grab" style={box}>
          <div>
            {badge}
            <b className="dd-seq-frame" title="자세한 단계는 다른 파일에 있다">
              <CornerDownRight size={12} /> 부르기
            </b>
            <span className="dd-seq-label">{name}</span>
            {item.note && <NotebookPen size={11} aria-label="메모 있음" />}
            {trouble && (
              <span className="dd-seq-trouble" title={trouble}>
                <TriangleAlert size={12} aria-label={trouble} />
              </span>
            )}
            {info?.file && !info.isLoop && (
              <Pressable {...button} aria-expanded={isOpen} aria-label={`${name} ${isOpen ? '접기' : '펼치기'}`} title={isOpen ? '접기' : '여기서 펼쳐 보기'} onClick={onToggle}>
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </Pressable>
            )}
            {info?.file && (
              <Pressable {...button} aria-label={`${name} 원문으로 가기`} title="원문으로 가기" onClick={onOpen}>
                <ExternalLink size={13} />
              </Pressable>
            )}
          </div>
          {only.map((line) => (
            <p key={line.id} title={line.text}>
              여기서만 : {line.text}
            </p>
          ))}
        </div>
      </div>
    </>
  );
}
