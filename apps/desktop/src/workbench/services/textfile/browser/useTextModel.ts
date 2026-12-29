import type { Uri } from 'contracts';
import { useEffect, useState } from 'react';
import { onUnexpectedError } from '../../../../base/common/event';
import type { ITextModel } from '../../../../editor/common/textModel';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ITextFileService } from '../common/textfiles';

/** 문서의 글. 문서 옆에서 그려지는 화면은 문서보다 먼저 뜰 수 있으므로, 읽을 때까지 기다린다. 그동안은 null */
export function useTextModel(uri: Uri | null): ITextModel | null {
  const texts = useService(ITextFileService);
  const [model, setModel] = useState<ITextModel | null>(() => (uri === null ? null : (texts.get(uri) ?? null)));
  useEffect(() => {
    if (uri === null) return setModel(null);
    let isLeft = false;
    let release = () => {};
    texts.acquire(uri).then((reference) => {
      if (isLeft) return reference.dispose();
      release = () => reference.dispose();
      setModel(reference.model);
    }, (error: unknown) => {
      if (!isLeft) setModel(null);
      onUnexpectedError(error);
    });
    return () => {
      isLeft = true;
      release();
    };
  }, [texts, uri]);
  return model?.uri === uri ? model : null;
}
