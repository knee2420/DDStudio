import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useState } from 'react';
import { SourceInput } from '../../../browser/SourceInput';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { Image } from '../common/Image';
import { ImageCropper } from './ImageCropper';
import './imageView.css';

function ImageView({ node, editor, selected, updateAttributes }: NodeViewProps) {
  const services = servicesOf(editor);
  const [cropping, setCropping] = useState(false);
  const { src, alt, title } = node.attrs as Record<'src' | 'alt' | 'title', string | null>;

  if (!src) {
    return (
      <NodeViewWrapper as="span">
        <SourceInput editor={editor} label="block.image" accept="image/*" onSubmit={(source) => updateAttributes({ src: source })} />
      </NodeViewWrapper>
    );
  }
  const url = services.resolveFile?.(src) ?? src;
  return (
    <NodeViewWrapper as="span" className="dd-image">
      {cropping ? (
        <ImageCropper
          editor={editor}
          url={url}
          name={src}
          onDone={(source) => {
            if (source) updateAttributes({ src: source });
            setCropping(false);
          }}
        />
      ) : (
        <img src={url} alt={alt ?? ''} title={title || undefined} data-drag-handle />
      )}
      {selected && editor.isEditable && !cropping && (
        <div className="dd-controls dd-image-bar">
          <input value={alt ?? ''} placeholder={message(services, 'image.alt')} aria-label={message(services, 'image.alt')} onChange={(event) => updateAttributes({ alt: event.target.value })} />
          {services.saveFile && (
            <button type="button" onClick={() => setCropping(true)}>
              {message(services, 'image.crop')}
            </button>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const ImageWithView = Image.extend({ addNodeView: () => ReactNodeViewRenderer(ImageView) });
