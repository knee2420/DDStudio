import { AUDIO_EXTENSIONS, IMAGE_EXTENSIONS, PDF_EXTENSIONS, VIDEO_EXTENSIONS } from 'editor-blocknote/light';
import { registerEmbed } from '../../../../editor/browser/embeds';
import { AudioEmbed, ImageEmbed, MarkdownEmbed, OutlineEmbed, PdfEmbed, VideoEmbed } from './embedBodies';
import './linkPreview';

registerEmbed(IMAGE_EXTENSIONS, ImageEmbed);
registerEmbed(AUDIO_EXTENSIONS, AudioEmbed);
registerEmbed(VIDEO_EXTENSIONS, VideoEmbed);
registerEmbed(PDF_EXTENSIONS, PdfEmbed);
registerEmbed(['outline'], OutlineEmbed);
registerEmbed(['md', 'markdown'], MarkdownEmbed);
