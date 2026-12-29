export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg', 'ico'] as const;
export const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov', 'mkv', 'm4v', 'ogv'] as const;
export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'] as const;
export const PDF_EXTENSIONS = ['pdf'] as const;

export const BLOCKNOTE_MEDIA_EXTENSIONS = {
  image: IMAGE_EXTENSIONS,
  video: VIDEO_EXTENSIONS,
  audio: AUDIO_EXTENSIONS,
  pdf: PDF_EXTENSIONS,
} as const;

export type BlockNoteMediaKind = keyof typeof BLOCKNOTE_MEDIA_EXTENSIONS;

const extOf = (name: string): string => /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';

/** 이름만 보고 그림인지 */
export const isImageFile = (name: string): boolean => (IMAGE_EXTENSIONS as readonly string[]).includes(extOf(name));

/** BlockNote가 전용 미디어/PDF 블록으로 다루는 파일인지 판별한다 */
export function blockNoteMediaKind(name: string): BlockNoteMediaKind | null {
  const ext = extOf(name);
  if (!ext) return null;
  for (const [kind, extensions] of Object.entries(BLOCKNOTE_MEDIA_EXTENSIONS) as [BlockNoteMediaKind, readonly string[]][]) {
    if (extensions.includes(ext)) return kind;
  }
  return null;
}
