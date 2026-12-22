import type { AnyExtension } from '@tiptap/core';
import { useState } from 'react';
import { parseMarkdown, serializeMarkdown } from '../src/common/markdown/markdown';

type Tab = 'markdown' | 'json' | 'css';

/** 편집기의 CSS 원문 */
const styles = import.meta.glob<string>('../src/**/*.css', { query: '?raw', import: 'default', eager: true });

interface InspectorProps {
  /** 지금 편집기 내용 (Markdown) */
  markdown: string;
  /** 지금 데모가 켠 확장 */
  extensions: AnyExtension[];
  /** 이 기능의 CSS 파일. 없으면 CSS 칸이 없다 */
  css?: string[];
}

/** 라이브 데모 아래칸: 지금 문서의 Markdown과 문서 JSON, 이 기능의 CSS를 보여 준다 */
export function Inspector({ markdown, extensions, css }: InspectorProps) {
  const [tab, setTab] = useState<Tab>('markdown');
  const doc = parseMarkdown(markdown, extensions);
  const reserialized = serializeMarkdown(doc, extensions);
  const stable = reserialized === markdown;

  return (
    <div className="inspector">
      <div className="inspector-tabs">
        <button aria-pressed={tab === 'markdown'} onClick={() => setTab('markdown')}>
          Markdown
        </button>
        <button aria-pressed={tab === 'json'} onClick={() => setTab('json')}>
          문서 JSON
        </button>
        {css && (
          <button aria-pressed={tab === 'css'} onClick={() => setTab('css')}>
            CSS
          </button>
        )}
        <span className={stable ? 'roundtrip ok' : 'roundtrip broken'}>{stable ? '왕복 일치' : '왕복 깨짐'}</span>
      </div>
      {tab === 'css' &&
        css?.map((file) => (
          <section key={file}>
            <p className="inspector-note">{file}</p>
            <pre>{styles[`../${file}`]}</pre>
          </section>
        ))}
      {tab === 'markdown' && (
        <>
          <pre>{markdown}</pre>
          {!stable && (
            <>
              <p className="inspector-note">다시 읽고 쓰면 이렇게 바뀝니다</p>
              <pre>{reserialized}</pre>
            </>
          )}
        </>
      )}
      {tab === 'json' && (
        <>
          <p className="inspector-note">지금 Markdown을 다시 읽은 문서</p>
          <pre>{JSON.stringify(doc, null, 2)}</pre>
        </>
      )}
    </div>
  );
}
