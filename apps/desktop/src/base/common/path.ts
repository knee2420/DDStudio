// 작업 폴더 기준 경로. 구분 글자는 언제나 '/'이고, 맨 위 폴더는 빈 글이다

export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
export const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const joinPath = (...parts: string[]): string => parts.filter(Boolean).join('/');

/** 점 없이 소문자. 없으면 빈 글 */
export const extensionOf = (path: string): string => {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};
export const withoutExtension = (path: string): string => {
  const extension = extensionOf(path);
  return extension ? path.slice(0, -extension.length - 1) : path;
};

/** folder 자신이거나 그 안에 있는지. 빈 글은 모두를 품는다 */
export const isInside = (path: string, folder: string): boolean => folder === '' || path === folder || path.startsWith(`${folder}/`);

/** 옮긴 뒤의 경로. 옮긴 것과 상관없으면 그대로 */
export const movedPath = (path: string, from: string, to: string): string => (isInside(path, from) ? to + path.slice(from.length) : path);

/** 이미 있는 이름이면 뒤에 번호를 붙인다 */
export function freeName(name: string, taken: (name: string) => boolean): string {
  if (!taken(name)) return name;
  const extension = extensionOf(name);
  const stem = withoutExtension(name);
  for (let n = 2; ; n += 1) {
    const next = `${stem} ${n}${extension ? `.${extension}` : ''}`;
    if (!taken(next)) return next;
  }
}
