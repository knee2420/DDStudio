import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import type { SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { PACES, type Pace } from './pacer';
import type { Step } from './tester';

export function PaceButtons({ pace, onChange }: { pace: Pace; onChange: (pace: Pace) => void }) {
  return (
    <div className="db-paces" role="group" aria-label="시험 속도">
      {PACES.map(({ value, label }) => (
        <Button key={value} size="sm" variant={pace === value ? 'subtle' : 'ghost'} aria-pressed={pace === value} onClick={() => onChange(value)}>{label}</Button>
      ))}
    </div>
  );
}

const short = (text: string) => (text.length > 120 ? `${text.slice(0, 120)}…` : text);
const stop = (e: SyntheticEvent) => e.stopPropagation();

interface NowBarProps {
  title: string;
  position: string;
  step: Step | undefined;
  pace: Pace;
  onPace: (pace: Pace) => void;
  onNext: () => void;
  onStop: () => void;
}

/** 시험이 도는 동안 화면 아래에 떠서 지금 하는 일을 알린다. 눌러도 데모의 초점, 고른 글, 열린 창이 풀리지 않게 한다 */
export function NowBar({ title, position, step, pace, onPace, onNext, onStop }: NowBarProps) {
  return createPortal(
    <div className="db-now" data-testid="now-bar" role="region" aria-label="시험 진행" onPointerDown={stop} onClick={stop} onMouseDown={(e) => (e.preventDefault(), e.stopPropagation())}>
      <div className="db-now-text">
        <small>{position} · {title}</small>
        <div data-testid="now">
          {!step && '준비하는 중'}
          {step?.kind === 'do' && <><Badge variant="neutral">할 일</Badge> {short(step.text)}</>}
          {step?.kind === 'check' && <><Badge variant={step.pass ? 'success' : 'danger'}>{step.pass ? '통과' : '실패'}</Badge> {step.text}</>}
        </div>
        <small>{step?.kind === 'check' ? `실제: ${short(step.actual) || '(비어 있음)'}` : '\u00a0'}</small>
      </div>
      <PaceButtons pace={pace} onChange={onPace} />
      <Button size="sm" variant="primary" disabled={pace === 'fast'} onClick={onNext}>다음</Button>
      <Button size="sm" variant="outline" onClick={onStop}>그만</Button>
    </div>,
    document.body,
  );
}
