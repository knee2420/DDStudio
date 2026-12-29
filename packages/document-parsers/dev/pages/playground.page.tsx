import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { DOCUMENT_FORMATS, formatOf, parseDocument, type ParsedDocument } from '../../src/index';
import { SAMPLES } from '../samples';

/** 표본을 누르거나 파일을 골라 읽은 글을 본다 */
function Playground() {
  const [state, setState] = useState<{ name: string; result: ParsedDocument | string } | null>(null);
  const read = (name: string, bytes: Uint8Array) => {
    const format = formatOf(name);
    try {
      setState({ name, result: format ? parseDocument(format, bytes) : '모르는 형식입니다' });
    } catch (error) {
      setState({ name, result: (error as Error).message });
    }
  };
  return (
    <div className="db-pane">
      <p>{DOCUMENT_FORMATS.map((format) => <Button key={format} size="sm" variant="outline" onClick={() => read(SAMPLES[format].name, SAMPLES[format].bytes)}>{SAMPLES[format].name}</Button>)}</p>
      <input type="file" aria-label="파일 고르기" onChange={(event) => void event.target.files?.[0]?.arrayBuffer().then((buffer) => read(event.target.files![0]!.name, new Uint8Array(buffer)))} />
      {state && (
        <section aria-label="읽은 글">
          <h3>{state.name}</h3>
          {typeof state.result === 'string' ? <p role="alert">{state.result}</p> : state.result.parts.map(({ name, markdown }, index) => <div key={index}><strong>{name ?? `${index + 1}번째`}</strong><pre>{markdown}</pre></div>)}
        </section>
      )}
    </div>
  );
}
export default {
  group: '써 보기', order: 1, title: '파일을 글로', badge: 'live', exportPath: 'document-parsers',
  description: '표본을 누르거나 내 파일을 골라, 어떤 글로 읽히는지 봅니다.',
  render: () => <Playground />,
} satisfies BookPage;
