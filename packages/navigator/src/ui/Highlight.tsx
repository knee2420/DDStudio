import type { TextRange } from '../core/types';

/** 맞은 자리를 강조한 글. ranges는 겹치지 않고 앞에서부터 온다 */
export function Highlight({ text, ranges }: { text: string; ranges: readonly TextRange[] }) {
  if (ranges.length === 0) return text;
  const composed = text.normalize('NFC');
  return (
    <>
      {ranges.map(([start, end], index) => (
        <span key={start}>
          {composed.slice(index === 0 ? 0 : ranges[index - 1]![1], start)}
          <mark className="dd-nav-mark">{composed.slice(start, end)}</mark>
        </span>
      ))}
      {composed.slice(ranges.at(-1)![1])}
    </>
  );
}
