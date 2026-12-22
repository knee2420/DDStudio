import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { SourceInput } from '../../../browser/SourceInput';
import { fileKind, isWebUrl } from '../../../common/fileKind';
import { servicesOf } from '../../../common/services';
import { Audio } from '../common/Audio';
import { Pdf } from '../common/Pdf';
import { Video } from '../common/Video';
import '../../../browser/media.css';
import './mediaView.css';

type MediaKind = 'pdf' | 'video' | 'audio';
const ACCEPT: Record<MediaKind, string> = { pdf: 'application/pdf', video: 'video/*', audio: 'audio/*' };

function MediaView({ node, editor, getPos, updateAttributes }: NodeViewProps) {
  const kind = node.type.name as MediaKind;
  const { src } = node.attrs as { src: string | null };

  const submit = (source: string) => {
    // 파일이 아닌 웹 주소는 YouTube로, 아니면(Vimeo 등) 임베드로 넣는다
    if (kind === 'video' && isWebUrl(source) && fileKind(source) !== 'video') {
      editor.commands.setNodeSelection(getPos()!);
      if (!editor.commands.setYoutubeVideo({ src: source })) editor.commands.insertContent({ type: 'embed', attrs: { url: source } });
    } else updateAttributes({ src: source });
  };
  if (!src) {
    return (
      <NodeViewWrapper>
        <SourceInput editor={editor} label={`block.${kind}`} accept={ACCEPT[kind]} onSubmit={submit} />
      </NodeViewWrapper>
    );
  }

  const url = servicesOf(editor).resolveFile?.(src) ?? src;
  return (
    <NodeViewWrapper className="dd-media" data-media={kind}>
      {kind === 'pdf' && <iframe src={url} title={src} />}
      {kind === 'audio' && <audio src={url} title={src} controls />}
      {kind === 'video' && <video src={url} title={src} controls />}
      {/* 재생 화면은 클릭을 가져가서, 블록을 고르고 끌 자리를 따로 둔다 */}
      <div className="dd-media-name" data-drag-handle>
        {src}
      </div>
    </NodeViewWrapper>
  );
}

const addNodeView = () => ReactNodeViewRenderer(MediaView);

export const PdfWithView = Pdf.extend({ addNodeView });
export const VideoWithView = Video.extend({ addNodeView });
export const AudioWithView = Audio.extend({ addNodeView });
