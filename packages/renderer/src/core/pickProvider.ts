import type { ProviderInfo, RenderSource } from '../contract/types';

const extensionOf = (name: string) => /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase();

/** 형식이 적혀 있으면 형식으로, 없거나 모르는 형식이면 확장자로 고른다. 앞에 등록한 것이 먼저다. */
export function pickProvider<P extends ProviderInfo>(providers: readonly P[], source: Pick<RenderSource, 'name' | 'mime'>): P | undefined {
  const mime = source.mime?.split(';')[0]!.trim().toLowerCase();
  const extension = extensionOf(source.name);
  return (
    (mime ? providers.find((p) => p.mimes.includes(mime)) : undefined) ??
    (extension ? providers.find((p) => p.extensions.includes(extension)) : undefined)
  );
}
