import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useState } from 'react';
import { toDocx, toEpub, toHtml, toPlainMarkdown } from '../../src/index';
import { MARKDOWN, sample } from '../sample';

const download = (name: string, data: BlobPart) => Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data])), download: name }).click();

/** 글을 고치면 옆의 미리보기가 바뀐다 */
function Playground() {
  const [markdown, setMarkdown] = useState(MARKDOWN);
  const [html, setHtml] = useState('');
  useEffect(() => void toHtml(sample(markdown)).then(setHtml), [markdown]);
  return (
    <div className="db-pane">
      <p>
        <Button size="sm" variant="outline" onClick={() => download('보고서.html', html)}>HTML</Button>
        <Button size="sm" variant="outline" onClick={() => void toDocx(sample(markdown)).then((bytes) => download('보고서.docx', bytes as BlobPart))}>워드</Button>
        <Button size="sm" variant="outline" onClick={() => void toEpub(sample(markdown)).then((bytes) => download('보고서.epub', bytes as BlobPart))}>EPUB</Button>
        <Button size="sm" variant="outline" onClick={() => void toPlainMarkdown(sample(markdown)).then((text) => download('보고서.md', text))}>Markdown</Button>
      </p>
      <textarea aria-label="문서" rows={12} value={markdown} onChange={(event) => setMarkdown(event.target.value)} style={{ width: '100%' }} />
      <iframe title="미리보기" sandbox="allow-same-origin" srcDoc={html} style={{ width: '100%', height: 480 }} />
    </div>
  );
}
export default {
  group: '써 보기', order: 1, title: '문서 내보내기', badge: 'live', exportPath: 'document-export',
  description: '글을 고치며 내보낸 모양을 보고, 파일로 받습니다.',
  render: () => <Playground />,
} satisfies BookPage;
