import { useEffect, useMemo, useState } from 'react';
import type { FileContent } from '../../contract/types';
import { useReview } from '../reviewContext';

const bytesOf = (content: FileContent | null) => (typeof content === 'string' ? new TextEncoder().encode(content) : content);
const IMAGE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon' };
const typeOf = (path: string) => IMAGE[/\.(\w+)$/.exec(path)?.[1]?.toLowerCase() ?? ''];
export const isPicture = (path: string) => typeOf(path) !== undefined;

function Picture({ side }: { side: 'before' | 'after' }) {
  const { review, t } = useReview();
  const content = review[side];
  const bytes = useMemo(() => bytesOf(content), [content]);
  const type = typeOf(review.entry.path);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!bytes || !type) return;
    const made = URL.createObjectURL(new Blob([bytes.slice()], { type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [bytes, type]);
  return (
    <figure data-tone={side === 'before' ? 'removed' : 'added'}>
      <figcaption>
        {t(side)} · {bytes ? t('binary.size', { size: bytes.length.toLocaleString() }) : t('none')}
      </figcaption>
      {bytes && url && <img src={url} alt={t('binary.preview', { side: t(side) })} />}
    </figure>
  );
}

/** 그림이면 보여 주고, 다른 파일이면 크기만 보여 준다 */
export function Pictures() {
  return (
    <div className="dd-vc-pictures">
      <Picture side="before" />
      <Picture side="after" />
    </div>
  );
}
