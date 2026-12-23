export const normalizePath = (raw: string): string => raw.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');

export const dirname = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const basename = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
export const extension = (path: string): string => /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
