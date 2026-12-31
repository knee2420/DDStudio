import { StreamdownTextPrimitive, type CodeHeaderProps, type StreamdownProps, type StreamdownTextComponents, type SyntaxHighlighterProps } from '@assistant-ui/react-streamdown';
import { createCjkPlugin } from '@streamdown/cjk';
import { Check, Copy } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { IconButton } from './IconButton';
import { useMessages } from './messages';

function CodeHeader({ language, code }: CodeHeaderProps) {
  const m = useMessages();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="agent-code-header">
      <span>{language && language !== 'unknown' ? language : ''}</span>
      <IconButton
        label={copied ? m.copied : m.copyCode}
        icon={copied ? Check : Copy}
        onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true), () => {})}
      />
    </div>
  );
}

const CodeBlock = ({ code }: SyntaxHighlighterProps) => <pre className="agent-code"><code>{code}</code></pre>;

const isWebLink = (url: string | undefined) => /^(https?:|mailto:)/i.test(url ?? '');

const elements: NonNullable<StreamdownProps['components']> = {
  table: ({ node: _, ...props }) => <div className="agent-table"><table {...props} /></div>,
  // 주소가 덜 들어왔거나 웹 주소가 아니면 누를 수 없게 둔다
  a: ({ href, children }) =>
    isWebLink(href) ? <a href={href} title={href} target="_blank" rel="noreferrer noopener">{children}</a> : <span>{children}</span>,
  // 에이전트가 읽은 문서에 속아 주소에 정보를 실어 보낼 수 있으므로, 웹의 그림은 저절로 불러오지 않는다
  img: ({ src, alt }) => {
    if (typeof src !== 'string') return null;
    if (src.startsWith('data:image/')) return <img src={src} alt={alt ?? ''} />;
    return isWebLink(src) ? <a href={src} title={src} target="_blank" rel="noreferrer noopener">{alt || src}</a> : <span>{alt}</span>;
  },
};

// 이 패키지의 타입은 코드 부품의 모양을 받아 주지 않아 직접 맞춘다
const components = { ...elements, CodeHeader, SyntaxHighlighter: CodeBlock } as unknown as StreamdownTextComponents;

// 한글 조사가 붙은 **굵은 글씨**를 알아보게 하고, "3~5일, 7~9일"이 취소선이 되지 않게 한다
const plugins = { cjk: createCjkPlugin({ singleTilde: false }) };

/** 지금 그리는 글 조각을 Markdown으로 보인다. 글이 다 들어오지 않아도 모양을 맞춘다 */
export const Markdown = memo(function Markdown() {
  return (
    <StreamdownTextPrimitive containerClassName="agent-text agent-markdown" components={components} plugins={plugins} controls={false} linkSafety={{ enabled: false }} />
  );
});
