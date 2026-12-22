import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { SourceInput } from '../../../browser/SourceInput';
import { isWebUrl } from '../../../common/fileKind';
import { servicesOf } from '../../../common/services';
import { Bookmark } from '../common/Bookmark';
import { Embed } from '../common/Embed';
import '../../../browser/media.css';
import './webEmbedView.css';

function BookmarkView({ node, editor, updateAttributes }: NodeViewProps) {
  const { url, title, description } = node.attrs as Record<'url' | 'title' | 'description', string>;

  const submit = async (address: string) => {
    if (!isWebUrl(address)) return;
    updateAttributes({ url: address });
    // 정보를 못 읽어도 주소는 남는다
    const info = await servicesOf(editor).readBookmark?.(address).catch(() => undefined);
    if (info && !editor.isDestroyed) updateAttributes({ title: info.title ?? '', description: info.description ?? '' });
  };

  if (!url) {
    return (
      <NodeViewWrapper>
        <SourceInput editor={editor} label="block.bookmark" onSubmit={(address) => void submit(address)} />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper data-drag-handle>
      <a className="dd-bookmark" href={isWebUrl(url) ? url : undefined} target="_blank" rel="noreferrer">
        <strong>{title || url}</strong>
        {description && <span>{description}</span>}
        <small>{url}</small>
      </a>
    </NodeViewWrapper>
  );
}

/** Vimeo는 보는 페이지를 띄우지 못하게 해서 재생 화면의 주소로 바꾼다 */
const frameUrl = (url: string) => url.replace(/^https?:\/\/(?:www\.)?vimeo\.com\/(\d+).*/, 'https://player.vimeo.com/video/$1');

const EmbedView = ({ node, editor, updateAttributes }: NodeViewProps) => {
  const { url } = node.attrs as { url: string };
  return (
    <NodeViewWrapper className="dd-media" data-media="embed">
      {isWebUrl(url) ? (
        <iframe src={frameUrl(url)} title={url} loading="lazy" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
      ) : (
        <SourceInput editor={editor} label="block.embed" onSubmit={(address) => isWebUrl(address) && updateAttributes({ url: address })} />
      )}
      {url && (
        <div className="dd-media-name" data-drag-handle>
          {url}
        </div>
      )}
    </NodeViewWrapper>
  );
};

export const BookmarkWithView = Bookmark.extend({ addNodeView: () => ReactNodeViewRenderer(BookmarkView) });
export const EmbedWithView = Embed.extend({ addNodeView: () => ReactNodeViewRenderer(EmbedView) });
