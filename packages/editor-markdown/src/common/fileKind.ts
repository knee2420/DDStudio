export type FileKind = 'image' | 'pdf' | 'video' | 'audio';

const EXTENSIONS: [FileKind, RegExp][] = [
  ['image', /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i],
  ['pdf', /\.pdf$/i],
  ['video', /\.(mp4|webm|mov|mkv|ogv)$/i],
  ['audio', /\.(mp3|wav|m4a|ogg|flac)$/i],
];

/** 파일 이름으로 어느 블록에 넣을지 가린다. 넣을 블록이 없으면 undefined */
export const fileKind = (path: string): FileKind | undefined => EXTENSIONS.find(([, pattern]) => pattern.test(path.split(/[?#]/)[0]))?.[0];

/** 웹 주소만 연다. `javascript:` 같은 주소를 막는다 */
export const isWebUrl = (url: string): boolean => /^https?:\/\//i.test(url);
