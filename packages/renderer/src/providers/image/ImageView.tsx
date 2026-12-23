import { useEffect, useState } from 'react';
import type { ViewProps } from '../../contract/types';
import { MarkerLayer } from '../../parts/MarkerLayer';
import '../../parts/parts.css';

export default function ImageView({ source, markers, onMarkerClick, onPageChange, onError }: ViewProps) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const type = source.mime ?? (/\.svg$/i.test(source.name) ? 'image/svg+xml' : '');
    const next = URL.createObjectURL(new Blob([source.bytes as Uint8Array<ArrayBuffer>], { type }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [source]);
  if (!url) return null;
  return (
    <div className="renderer-image">
      <div className="renderer-image-frame">
        <img src={url} alt={source.name} onLoad={() => onPageChange?.(1, 1)} onError={() => onError(source.name)} />
        <MarkerLayer markers={markers} onClick={onMarkerClick} />
      </div>
    </div>
  );
}
