import { AddressButton, AddressHtml } from '../../../browser/AddressButton';
import { blockWithView, updateProps, type BlockViewProps } from '../../../browser/blockView';
import { addressRules } from '../../../common/blockSpec';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { isWebUrl } from '../../../common/webUrl';
import { bookmarkConfig, embedConfig } from '../common/WebEmbed';
import '../../../browser/media.css';
import './webEmbedView.css';

function BookmarkView({ block, editor }: BlockViewProps<typeof bookmarkConfig>) {
  const { url, title, description } = block.props;
  if (!url) return <AddressButton block={block} editor={editor} />;
  return (
    <a className="dd-bookmark" href={isWebUrl(url) ? url : undefined} target="_blank" rel="noreferrer">
      <strong>{title || url}</strong>
      {description && <span>{description}</span>}
      <small>{url}</small>
    </a>
  );
}

/** Vimeo는 보는 페이지를 띄우지 못하게 해서 재생 화면의 주소로 바꾼다 */
const frameUrl = (url: string) => url.replace(/^https?:\/\/(?:www\.)?vimeo\.com\/(\d+).*/, 'https://player.vimeo.com/video/$1');

const EmbedView = ({ block, editor }: BlockViewProps<typeof embedConfig>) => {
  const { url } = block.props;
  if (!url) return <AddressButton block={block} editor={editor} />;
  return (
    <div className="dd-media" data-media="embed">
      {isWebUrl(url) && <iframe src={frameUrl(url)} title={url} loading="lazy" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />}
      <div className="dd-media-name">{url}</div>
    </div>
  );
};

/** 다른 프로그램에 붙이면 제목에 링크를 건다 */
const BookmarkHtml = ({ block: { props } }: BlockViewProps<typeof bookmarkConfig>) => (props.url ? <a href={props.url}>{props.title || props.url}</a> : null);

export const bookmarkWithView = blockWithView(bookmarkConfig, { ...addressRules, toExternalHTML: BookmarkHtml }, BookmarkView);
export const embedWithView = blockWithView(embedConfig, { ...addressRules, toExternalHTML: AddressHtml }, EmbedView);

/** 웹 주소만 받는다. 북마크는 페이지의 제목과 설명도 읽는다 */
export async function setBookmarkAddress(editor: DocumentEditor, id: string, address: string): Promise<void> {
  if (!isWebUrl(address)) return;
  updateProps(editor, id, { url: address, title: '', description: '' });
  // 정보를 못 읽어도 주소는 남는다
  const info = await editor.services.readBookmark?.(address).catch(() => undefined);
  if (info) updateProps(editor, id, { title: info.title ?? '', description: info.description ?? '' });
}
export const setEmbedAddress = (editor: DocumentEditor, id: string, address: string) => void (isWebUrl(address) && updateProps(editor, id, { url: address }));
