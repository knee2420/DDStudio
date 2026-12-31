export const normalizePath = (raw: string): string => raw.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');

export const dirname = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
/** 폴더 자신은 넣지 않는다. 빈 글은 전체다 */
export const isInside = (path: string, folder: string): boolean => folder === '' || path.startsWith(`${folder}/`);
export const basename = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
export const extension = (path: string): string => /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
