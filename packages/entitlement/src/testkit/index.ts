import { isSameSubject, type EntitlementProvider, type Subject } from '../contract/provider';

export interface ProviderCase {
  title: string;
  /** 어긋나면 던진다 */
  run(provider: EntitlementProvider): Promise<void>;
}

const ME: Subject = { user: 'user-1', team: null };
const TEAM: Subject = { user: 'user-1', team: 'team-1' };
const must = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};
const load = (provider: EntitlementProvider, subject: Subject) => provider.load(subject, new AbortController().signal);

/** 요금제를 알아 오는 방식이라면 모두 지켜야 하는 것 */
export const providerCases: readonly ProviderCase[] = [
  {
    title: '물은 사람의 권한을 준다',
    async run(provider) {
      for (const subject of [ME, TEAM]) must(isSameSubject((await load(provider, subject)).grant.subject, subject), '다른 사람의 권한을 주었다');
    },
  },
  {
    title: '기한은 준 때보다 뒤다',
    async run(provider) {
      const { grant } = await load(provider, ME);
      must(grant.validUntil === null || grant.validUntil > grant.issuedAt, '받자마자 기한이 지난다');
    },
  },
  {
    title: '증서를 주었으면 같은 권한으로 되살린다',
    async run(provider) {
      const { grant, receipt } = await load(provider, TEAM);
      if (receipt === undefined) return;
      must(provider.restore !== undefined, '증서는 주는데 되살리지 못한다');
      must(JSON.stringify(await provider.restore!(receipt)) === JSON.stringify(grant), '되살린 것이 다르다');
    },
  },
  {
    title: '알아볼 수 없는 증서는 던진다',
    async run(provider) {
      if (!provider.restore) return;
      const accepted = await provider.restore('가짜').then(() => true, () => false);
      must(!accepted, '가짜 증서를 받아들였다');
    },
  },
];
