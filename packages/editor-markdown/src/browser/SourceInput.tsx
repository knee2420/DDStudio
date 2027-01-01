import type { Editor } from '@tiptap/core';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { useRef, useState } from 'react';
import { message } from './messages';
import type { MessageKey } from '../common/messageKey';
import { servicesOf } from '../common/services';
import './sourceInput.css';

interface SourceInputProps {
  editor: Editor;
  label: MessageKey;
  /** 고를 수 있는 파일. 없으면 주소만 받는다 */
  accept?: string;
  onSubmit: (source: string) => void;
}

/** 이미지, 동영상, 북마크처럼 주소나 파일이 있어야 하는 블록의 빈 자리 */
export function SourceInput({ editor, label, accept, onSubmit }: SourceInputProps) {
  const services = servicesOf(editor);
  const [source, setSource] = useState('');
  const [failed, setFailed] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      onSubmit(await services.saveFile!(chosen));
    } catch {
      setFailed(true);
    }
  };

  if (!editor.isEditable) return null;
  return (
    <form
      className="dd-controls dd-source-input"
      onSubmit={(event) => {
        event.preventDefault();
        if (source.trim()) onSubmit(source.trim());
      }}
    >
      <strong>{message(services, label)}</strong>
      <Input variant="plain"
        value={source}
        placeholder={message(services, 'source.address')}
        aria-label={message(services, 'source.address')}
        onChange={(event) => setSource(event.target.value)}
      />
      <Pressable type="submit">{message(services, 'source.insert')}</Pressable>
      {accept && services.saveFile && (
        <>
          <Pressable onClick={() => file.current?.click()}>
            {message(services, 'source.choose')}
          </Pressable>
          <input ref={file} type="file" accept={accept} hidden onChange={(event) => void choose(event.target.files?.[0])} />
        </>
      )}
      {failed && <span role="alert">{message(services, 'source.failed')}</span>}
    </form>
  );
}
