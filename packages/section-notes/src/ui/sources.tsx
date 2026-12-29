import type { CommentMaterial, Uri } from 'contracts';
import { FileText, Film, Globe, Image, ListTree, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SourceKind } from '../contract/sources';
import { useHost } from './host';

const ICONS: Readonly<Record<SourceKind, LucideIcon>> = { image: Image, video: Film, pdf: FileText, web: Globe, outline: ListTree, document: FileText };
export function SourceIcon({ kind, size = 13 }: { kind: SourceKind; size?: number }) {
  const Picture = ICONS[kind];
  return <Picture size={size} aria-hidden />;
}
/** 그림이나 PDF 첫 쪽 */
export function Thumbnail({ material, from }: { material: CommentMaterial; from: Uri }) {
  const host = useHost();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    host.thumbnail(material, from).then((next) => !left && setUrl(next), () => undefined);
    return () => { left = true; };
  }, [material.uri, from]);
  return <button type="button" className="sn-thumbnail" title={material.title} aria-label={`${material.title} 열기`} onClick={() => host.open(material)}>{url ? <img src={url} alt="" draggable={false} /> : <span>{material.uri?.split('.').at(-1)?.toUpperCase()}</span>}</button>;
}
