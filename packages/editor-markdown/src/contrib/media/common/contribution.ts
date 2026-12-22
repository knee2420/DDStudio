import type { Contribution } from '../../../common/contribution';
import { Audio } from './Audio';
import { Pdf } from './Pdf';
import { Video } from './Video';
import { Youtube } from './Youtube';

/** 동영상, 오디오, PDF */
export const media: Contribution = {
  name: 'media',
  extensions: [Pdf, Video, Youtube, Audio],
  menuItems: [
    { id: 'video', group: 'media', label: 'block.video', icon: '▶', keywords: ['video', 'youtube', '영상'], run: (editor) => editor.commands.insertContent({ type: 'video' }) },
    { id: 'audio', group: 'media', label: 'block.audio', icon: '♪', keywords: ['audio', 'sound', '소리'], run: (editor) => editor.commands.insertContent({ type: 'audio' }) },
    { id: 'pdf', group: 'media', label: 'block.pdf', icon: 'PDF', keywords: ['pdf'], run: (editor) => editor.commands.insertContent({ type: 'pdf' }) },
  ],
};
