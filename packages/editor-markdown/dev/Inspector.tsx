import type { AnyExtension } from '@tiptap/core';
import { useState } from 'react';
import { parseMarkdown, serializeMarkdown } from '../src/common/markdown/markdown';

type Tab = 'markdown' | 'json';

interface InspectorProps {
  /** 지금 편집기 내용 (Markdown) */
  markdown: string;
  /** 지금 데모가 켠 확장 */
  extensions: AnyExtension[];
}

/** 라이브 데모 아래칸: 지금 문서를 Markdown과 문서 JSON으로 보여 준다 */
export function Inspector({ markdown, extensions }: InspectorProps) {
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
        <span className={stable ? 'roundtrip ok' : 'roundtrip broken'}>{stable ? '왕복 일치' : '왕복 깨짐'}</span>
      </div>
      {tab === 'markdown' ? (
        <>
          <pre>{markdown}</pre>
          {!stable && (
            <>
              <p className="inspector-note">다시 읽고 쓰면 이렇게 바뀝니다</p>
              <pre>{reserialized}</pre>
            </>
          )}
        </>
      ) : (
        <>
          <p className="inspector-note">지금 Markdown을 다시 읽은 문서</p>
          <pre>{JSON.stringify(doc, null, 2)}</pre>
        </>
      )}
    </div>
  );
}
