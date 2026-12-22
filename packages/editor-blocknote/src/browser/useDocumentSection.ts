import { useEffect, useState } from 'react';
import type { DocumentEditor } from '../common/DocumentEditor';
import { readSection } from '../common/markdown/section';
import type { DocumentLocation } from '../common/services';
import './documentSection.css';

/** 다른 문서(이름이 비면 지금 문서)의 한 부분. 아직이면 undefined, 없으면 null. 원본이 바뀌면 다시 읽는다 */
export function useDocumentSection(editor: DocumentEditor, { target, heading, block }: DocumentLocation): string | null | undefined {
  const [markdown, setMarkdown] = useState<string | null>();

  useEffect(() => {
    const { readDocument, watchDocument } = editor.services;
    let current = true;
    const read = async () => {
      const source = target ? await readDocument?.(target).catch(() => null) : editor.getMarkdown();
      if (current) setMarkdown(source ? readSection(source, { target, heading, block }) : null);
    };
    void read();
    const stop = target ? watchDocument?.(target, () => void read()) : editor.onChange(() => void read());
    return () => {
      current = false;
      stop?.();
    };
  }, [editor, target, heading, block]);

  return markdown;
}
