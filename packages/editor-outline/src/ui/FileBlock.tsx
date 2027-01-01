import { Pressable } from 'design-kit/core/inputs/pressable';
import { File, FileText, Globe, Image, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getTargetExtension, getTargetName, isWebTarget, type FileDisplay, type NodeId, type OutlineNodeFile } from '../core';
import { useOutline } from './context';
import type { FileKindId } from './host';

const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp']);
const ICONS: Record<FileKindId | 'web' | 'file', LucideIcon> = { image: Image, pdf: FileText, web: Globe, file: File };
const COVER_WIDTH = { small: 120, large: 320 };

/** 종류는 파일에 적지 않고 확장자로 그때그때 정한다. */
function kindOf(target: string): keyof typeof ICONS {
  if (isWebTarget(target)) return 'web';
  const extension = getTargetExtension(target);
  if (IMAGE.has(extension)) return 'image';
  return extension === 'pdf' ? 'pdf' : 'file';
}

/** 불릿에 딸린 파일 하나. 그릴 수 없으면 이름만 보인다. */
export function FileBlock({ nodeId, file, readOnly = false }: { nodeId: NodeId; file: OutlineNodeFile; readOnly?: boolean }) {
  const { store, host, t } = useOutline();
  const { files } = host;
  const { target } = file;
  const kind = kindOf(target);
  const name = getTargetName(target);
  const url = files && kind !== 'web' ? files.resolveUrl(target) : null;
  const isMissing = files !== undefined && kind !== 'web' && url === null;
  const display: FileDisplay = url && (kind === 'image' || kind === 'pdf') ? (files?.display?.[kind] ?? 'small') : 'title';
  const Icon = isMissing ? TriangleAlert : ICONS[kind];

  const open = () => {
    if (kind === 'web') host.openLink?.(target);
    else files?.open(target, file.options);
  };
  const label = (
    <span className="dd-outline-file-name">
      <Icon size={14} aria-hidden />
      <span>{name}</span>
    </span>
  );

  return (
    <div className="dd-outline-file" data-row-control>
      <Pressable
        data-missing={isMissing || undefined}
        title={isMissing ? t('fileMissing', { target }) : target}
        onClick={open}
        onMouseOver={(event) => host.hoverLink?.(target, event.currentTarget, event.nativeEvent)}
      >
        {display === 'title' && label}
        {display !== 'title' && kind === 'image' && <img src={url!} alt={name} loading="lazy" draggable={false} data-size={display} />}
        {display !== 'title' && kind === 'pdf' && <PdfCover target={target} width={COVER_WIDTH[display]} name={name} fallback={label} />}
      </Pressable>
      {!readOnly && (
        <Pressable className="dd-outline-icon" data-reveal title={t('detach')} aria-label={t('detach')} onClick={() => store.getState().detachFile(nodeId)}>
          <X size={12} />
        </Pressable>
      )}
    </div>
  );
}

/** 첫 쪽 그림. 만드는 데 품이 들어 화면에 들어왔을 때에만 부탁한다. */
function PdfCover({ target, width, name, fallback }: { target: string; width: number; name: string; fallback: ReactNode }) {
  const { files } = useOutline().host;
  const ref = useRef<HTMLSpanElement>(null);
  const [cover, setCover] = useState<string | null>(null);
  const thumbnail = files?.thumbnail;

  useEffect(() => {
    setCover(null);
    if (!thumbnail) return;
    let stale = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      // 표지를 못 만들면 이름으로 보인다
      thumbnail(target, width).then((image) => !stale && setCover(image), () => undefined);
    });
    observer.observe(ref.current!);
    return () => {
      stale = true;
      observer.disconnect();
    };
  }, [target, width, thumbnail]);

  return <span ref={ref}>{cover ? <img src={cover} alt={name} width={width} draggable={false} /> : fallback}</span>;
}
