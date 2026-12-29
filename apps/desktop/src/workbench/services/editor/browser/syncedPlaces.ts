import type { Uri } from 'contracts';
import type { SyncedPlace, SyncedPlaces } from 'editor-blocknote';

const SYNCED_BLOCK = /:::syncedBlock\s*\{([^}\n]*)\}/g;
const attribute = (attributes: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1] ?? '';

/** 글에 적힌 동기화 블록 중 이 원본을 가리키는 것의 문서 이름들 */
export const syncedTargets = (text: string, block: string): string[] =>
  [...text.matchAll(SYNCED_BLOCK)].flatMap(([, attributes = '']) => (attribute(attributes, 'block') === block ? [attribute(attributes, 'target')] : []));

interface Sources {
  /** 원본 문서를 이은 다른 문서와, 링크가 적힌 줄 */
  linksTo(uri: Uri): Promise<readonly { uri: Uri; places: readonly { text: string }[] }[]>;
  read(uri: Uri): Promise<string>;
  resolve(target: string, from: Uri): Promise<Uri | null>;
  describe(uri: Uri): Promise<SyncedPlace>;
}

/** 원본이 이어진 문서들. 다른 문서는 색인에게 묻고, 색인이 세지 않는 자기 자신은 직접 읽는다 */
export async function findSyncedPlaces(original: Uri, block: string, sources: Sources): Promise<SyncedPlaces> {
  const [others, text] = await Promise.all([sources.linksTo(original), sources.read(original)]);
  const own = await Promise.all(syncedTargets(text, block).map(async (target) => target === '' || (await sources.resolve(target, original)) === original));
  const holders = others.filter(({ places }) => places.some((place) => syncedTargets(place.text, block).length > 0)).map(({ uri }) => uri);
  return {
    original: await sources.describe(original),
    copies: await Promise.all([...(own.includes(true) ? [original] : []), ...holders].map((uri) => sources.describe(uri))),
  };
}
