import { Input } from 'design-kit/core/inputs/input';
import { useRef } from 'react';

interface InlineEditProps {
  value: string;
  label: string;
  onDone: (value: string | null) => void;
}

/** 그 자리에서 이름을 고치는 칸. Enter와 바깥 누르기는 저장, Esc는 취소 */
export function InlineEdit({ value, label, onDone }: InlineEditProps) {
  const done = useRef(false);
  const finish = (next: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(next);
  };
  return (
    <Input variant="plain"
      className="dd-seq-inline"
      aria-label={label}
      defaultValue={value}
      autoFocus
      onFocus={(event) => event.target.select()}
      onBlur={(event) => finish(event.target.value)}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        // 한글을 조합하는 중의 Enter는 글자를 끝내는 것이다
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') finish(event.currentTarget.value);
        if (event.key === 'Escape') finish(null);
      }}
    />
  );
}
