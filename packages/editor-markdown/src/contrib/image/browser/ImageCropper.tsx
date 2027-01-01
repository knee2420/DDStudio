import type { Editor } from '@tiptap/core';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { useRef, useState, type PointerEvent } from 'react';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import './imageCropper.css';

const SHAPES = ['rectangle', 'rounded', 'ellipse'] as const;
type Shape = (typeof SHAPES)[number];

/** 그림 크기에 대한 비율 (0~1) */
interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ImageCropperProps {
  editor: Editor;
  url: string;
  /** 원래 파일 이름 */
  name: string;
  /** 새 파일의 경로. 취소하면 없다 */
  onDone: (source?: string) => void;
}

/** 이미지 자르기. 원본은 두고, 잘라낸 그림을 새 파일로 저장한다. Markdown에 자르기 표기가 없기 때문이다 */
export function ImageCropper({ editor, url, name, onDone }: ImageCropperProps) {
  const services = servicesOf(editor);
  const [shape, setShape] = useState<Shape>('rectangle');
  const [area, setArea] = useState<Area>({ x: 0, y: 0, width: 1, height: 1 });
  const [failed, setFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const point = (event: PointerEvent) => {
    const rect = image.current!.getBoundingClientRect();
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  };
  const drag = (event: PointerEvent) => {
    if (!start.current) return;
    const { x, y } = point(event);
    const from = start.current;
    setArea({ x: Math.min(x, from.x), y: Math.min(y, from.y), width: Math.abs(x - from.x), height: Math.abs(y - from.y) });
  };
  const apply = async () => {
    try {
      const blob = await crop(image.current!, area, shape);
      const file = new File([blob], `${name.split(/[\\/]/).at(-1)!.replace(/\.\w+$/, '')}-crop.png`, { type: 'image/png' });
      onDone(await services.saveFile!(file));
    } catch {
      setFailed(true);
    }
  };

  const percent = (value: number) => `${value * 100}%`;
  return (
    <div className="dd-cropper">
      <div
        className="dd-cropper-stage"
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = point(event);
        }}
        onPointerMove={drag}
        onPointerUp={() => {
          start.current = null;
          // 누르기만 했으면 전체를 고른 것으로 본다
          if (area.width < 0.01 || area.height < 0.01) setArea({ x: 0, y: 0, width: 1, height: 1 });
        }}
      >
        <img ref={image} src={url} alt="" crossOrigin="anonymous" draggable={false} />
        <div className="dd-cropper-area" data-shape={shape} style={{ left: percent(area.x), top: percent(area.y), width: percent(area.width), height: percent(area.height) }} />
      </div>
      <div className="dd-controls dd-image-bar">
        {SHAPES.map((name) => (
          <Pressable key={name} aria-pressed={shape === name} onClick={() => setShape(name)}>
            {message(services, `crop.${name}`)}
          </Pressable>
        ))}
        <span>{message(services, 'crop.guide')}</span>
        <Pressable onClick={() => void apply()}>
          {message(services, 'action.apply')}
        </Pressable>
        <Pressable onClick={() => onDone()}>
          {message(services, 'action.cancel')}
        </Pressable>
        {failed && <span role="alert">{message(services, 'image.failed')}</span>}
      </div>
    </div>
  );
}

async function crop(image: HTMLImageElement, area: Area, shape: Shape): Promise<Blob> {
  await image.decode();
  const width = Math.round(area.width * image.naturalWidth);
  const height = Math.round(area.height * image.naturalHeight);
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d')!;
  if (shape === 'ellipse') context.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
  else context.roundRect(0, 0, width, height, shape === 'rounded' ? Math.min(width, height) * 0.12 : 0);
  context.clip();
  context.drawImage(image, -area.x * image.naturalWidth, -area.y * image.naturalHeight);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('empty image'))), 'image/png'));
}
