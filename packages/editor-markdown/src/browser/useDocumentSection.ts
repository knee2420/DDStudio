import type { Editor } from '@tiptap/core';
import { useEffect, useState } from 'react';
import { readSection } from '../common/markdown/section';
import { servicesOf, type DocumentLocation } from '../common/services';
import './documentSection.css';

/** 다른 문서(이름이 비면 지금 문서)의 한 부분. 아직이면 undefined, 없으면 null. 원본이 바뀌면 다시 읽는다 */
export function useDocumentSection(editor: Editor, { target, heading, block }: DocumentLocation): string | null | undefined {
  const [markdown, setMarkdown] = useState<string | null>();

  useEffect(() => {
    const services = servicesOf(editor);
    let current = true;
    const read = async () => {
      const source = target
        ? await services.readDocument?.(target).catch(() => null)
        : editor.getMarkdown();
      if (current) setMarkdown(source ? readSection(source, { target, heading, block }) : null);
    };
    void read();

    if (target) {
      const stop = services.watchDocument?.(target, () => void read());
      return () => {
        current = false;
        stop?.();
      };
    }
    const onUpdate = () => void read();
    editor.on('update', onUpdate);
    return () => {
      current = false;
      editor.off('update', onUpdate);
    };
  }, [editor, target, heading, block]);

  return markdown;
}
