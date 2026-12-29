import { AppError } from '../../../../platform/ipc/common/appError';

/** 화면에 그려진 쪽에서 한 네모를 그림으로. 여러 쪽에 걸쳐도 된다 */
export async function captureRegion(root: Element, box: DOMRect): Promise<Blob> {
  const parts = [...root.querySelectorAll<HTMLCanvasElement | HTMLImageElement>('canvas, img')].flatMap((element) => {
    const own = element.getBoundingClientRect();
    const isHit = own.width > 0 && own.right > box.left && own.left < box.right && own.bottom > box.top && own.top < box.bottom;
    return isHit ? [{ element, own }] : [];
  });
  if (parts.length === 0) throw new AppError('invalid', '그 자리에는 그릴 것이 없습니다');
  // 화면보다 자세히 그려 둔 것이 있으면 그만큼 살린다
  const scale = Math.max(1, ...parts.map(({ element, own }) => ('naturalWidth' in element ? element.naturalWidth : element.width) / own.width));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const { element, own } of parts) context.drawImage(element, (own.left - box.left) * scale, (own.top - box.top) * scale, own.width * scale, own.height * scale);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new AppError('io_error', '그림으로 만들지 못했습니다'))), 'image/png'));
}
