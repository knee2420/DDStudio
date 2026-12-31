import { useEffect, useState } from 'react';
import type { IDisposable } from '../common/lifecycle';

/** 그림을 빌려 주는 곳. 다 본 쪽이 dispose를 부르면 놓는다 */
export interface ImageLender {
  image(imageId: string, width: number): IDisposable & { readonly url: Promise<string> };
}

/** 그림의 주소. 아직 오지 않았거나 없으면 null. 화면에서 사라지면 돌려준다 */
export function useImage(lender: ImageLender, imageId: string | null | undefined, width: number): string | null {
  const [loaded, setLoaded] = useState<{ imageId: string; url: string } | null>(null);
  useEffect(() => {
    if (!imageId) return;
    let left = false;
    const image = lender.image(imageId, width);
    void image.url.then((url) => !left && setLoaded({ imageId, url }), () => undefined);
    return () => {
      left = true;
      image.dispose();
    };
  }, [lender, imageId, width]);
  // 앞 그림의 주소는 이미 돌려줬을 수 있다
  return imageId && loaded?.imageId === imageId ? loaded.url : null;
}
