import { registerEmbed } from '../../../../editor/browser/embeds';
import { AudioEmbed, ImageEmbed, MarkdownEmbed, OutlineEmbed, PdfEmbed, VideoEmbed } from './embedBodies';
import './linkPreview';

registerEmbed(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'bmp'], ImageEmbed);
registerEmbed(['mp3', 'wav', 'm4a', 'ogg', 'flac'], AudioEmbed);
registerEmbed(['mp4', 'webm', 'mov', 'mkv'], VideoEmbed);
registerEmbed(['pdf'], PdfEmbed);
registerEmbed(['outline'], OutlineEmbed);
registerEmbed(['md', 'markdown'], MarkdownEmbed);
