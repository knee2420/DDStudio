import type { Grant, GrantStore } from './types';

export function memoryGrants(grants: Grant[] = []): GrantStore {
  let kept = [...grants];
  return {
    list: async () => [...kept],
    add: async (grant) => void kept.push(grant),
    remove: async (site) => void (kept = kept.filter((one) => one.site !== site)),
  };
}

/** 내 계정으로 읽는 허락은 그냥 읽는 허락을 품는다. 거꾸로는 아니다 */
export async function isGranted(store: GrantStore, site: string, run: string | null, signedIn: boolean): Promise<boolean> {
  return (await store.list()).some((grant) => grant.site === site && (grant.run === null || grant.run === run) && (grant.signedIn || !signedIn));
}
