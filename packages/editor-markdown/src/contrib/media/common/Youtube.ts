import { Youtube as TiptapYoutube } from '@tiptap/extension-youtube';

/** YouTube. `:::youtube {src="주소" …} :::` (Tiptap의 YouTube) */
export const Youtube = TiptapYoutube.configure({
  nocookie: true,
  HTMLAttributes: { sandbox: 'allow-scripts allow-same-origin allow-presentation' },
});
