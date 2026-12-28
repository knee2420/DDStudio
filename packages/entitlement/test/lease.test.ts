import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { CATALOG } from '../dev/catalog';
import { createEntitlements, type EntitlementProvider, type Grant, type Subject } from '../src/index';
import { createFixedProvider } from '../src/providers/fixed/index';
import { createSignedProvider } from '../src/providers/signed/index';
import { providerCases } from '../src/testkit/index';

const DAY = 24 * 60 * 60_000;
const START = Date.UTC(2027, 1, 3);
const ME: Subject = { user: 'user-1', team: null };
let keys: { privateKey: CryptoKey; publicKey: CryptoKey };
beforeAll(async () => void (keys = await generateKeyPair('EdDSA')));

/** 가짜 서버. 바꿔 가며 어긋난 증서를 만든다 */
function createServer() {
  const server = {
    now: START, isOnline: true, plan: 'pro', policies: [] as unknown[], issuer: 'https://plans.test', audience: 'ddstudio', key: keys.privateKey,
    async issue({ user, team }: Subject) {
      if (!server.isOnline) throw new Error('offline');
      const at = server.now / 1000;
      return new SignJWT({ plan: server.plan, team, policies: server.policies }).setProtectedHeader({ alg: 'EdDSA' }).setSubject(user).setIssuer(server.issuer).setAudience(server.audience).setIssuedAt(at).setExpirationTime(at + (3 * DAY) / 1000).sign(server.key);
    },
  };
  return server;
}
const providerFor = async (server: ReturnType<typeof createServer>) =>
  createSignedProvider({ fetchReceipt: server.issue, publicKey: await exportJWK(keys.publicKey), issuer: 'https://plans.test', audience: 'ddstudio' });
const createReceipts = () => {
  const box = { saved: null as string | null, read: async () => box.saved, write: async (receipt: string) => void (box.saved = receipt), clear: async () => void (box.saved = null) };
  return box;
};

describe.each([
  ['fixed', async () => createFixedProvider({ plan: 'pro' })],
  ['signed', async () => providerFor(createServer())],
] as [string, () => Promise<EntitlementProvider>][])('%s가 지키는 것', (_, create) => {
  it.each(providerCases)('$title', async ({ run }) => run(await create()));
});

describe('서명된 증서', () => {
  async function start(server = createServer(), receipts = createReceipts()) {
    const open = async (subject = ME) => {
      const entitlements = createEntitlements({ catalog: CATALOG, provider: await providerFor(server), receipts, graceMs: 7 * DAY, now: () => server.now });
      await entitlements.setSubject(subject);
      return entitlements;
    };
    return { server, receipts, open };
  }

  it('인터넷 없이 다시 켜도 기한과 봐주는 시간까지 쓴다', async () => {
    const { server, open } = await start();
    await open();
    server.isOnline = false;
    const { getView } = await open();
    expect(getView()).toMatchObject({ plan: 'pro', basis: 'fresh' });
    server.now = START + 10 * DAY;
    expect(getView()).toMatchObject({ plan: 'pro', basis: 'grace' });
    server.now += 1;
    expect(getView()).toMatchObject({ plan: 'free', basis: 'base' });
  });
  it('시계를 되돌려도 늘어나지 않는다', async () => {
    const { server, open } = await start();
    const { getView } = await open();
    server.now = START - DAY;
    expect(getView().basis).toBe('base');
  });
  it('기한이 지나도 팀이 막은 것은 그대로다', async () => {
    const { server, open } = await start();
    server.policies = [{ deny: ['doc.ocr'], limits: {} }];
    const { check } = await open();
    server.now = START + 30 * DAY;
    expect(check('doc.ocr')).toMatchObject({ denial: { code: 'policy.denied' } });
  });
  it.each([
    ['다른 열쇠로 서명한 것', async (server: ReturnType<typeof createServer>) => void (server.key = (await generateKeyPair('EdDSA')).privateKey)],
    ['다른 곳이 준 것', async (server) => void (server.issuer = 'https://other.test')],
    ['다른 앱의 것', async (server) => void (server.audience = 'other')],
    ['모르는 요금제', async (server) => void (server.plan = 'gold')],
  ] as [string, (server: ReturnType<typeof createServer>) => Promise<void>][])('%s은 받지 않는다', async (_, change) => {
    const { server, open } = await start();
    await change(server);
    const { getView } = await open();
    expect(getView()).toMatchObject({ plan: 'free', basis: 'base' });
    expect(getView().error).toBeInstanceOf(Error);
  });
  it('다른 사람의 증서로는 켜지지 않는다', async () => {
    const { server, open } = await start();
    await open();
    server.isOnline = false;
    expect((await open({ user: 'user-2', team: null })).getView().plan).toBe('free');
    expect((await open({ user: 'user-1', team: 'team-1' })).getView().plan).toBe('free');
  });
  it('나가면 증서를 지운다', async () => {
    const { receipts, open } = await start();
    const entitlements = await open();
    expect(receipts.saved).not.toBeNull();
    await entitlements.setSubject(null);
    expect(receipts.saved).toBeNull();
    expect(entitlements.getView()).toMatchObject({ plan: 'free', subject: null });
  });
});

it('사람이 바뀌면 앞사람의 권한을 바로 버리고, 늦게 온 답도 쓰지 않는다', async () => {
  const waiting = new Map<string, (plan: string) => void>();
  const provider: EntitlementProvider = {
    id: 'slow',
    load: (subject) => new Promise((resolve) => waiting.set(subject.user, (plan) => resolve({ grant: { subject, plan, policies: [], issuedAt: 0, validUntil: null } satisfies Grant }))),
  };
  const { setSubject, getView } = createEntitlements({ catalog: CATALOG, provider });
  const first = setSubject(ME);
  expect(getView()).toMatchObject({ plan: 'free', isLoading: true });
  const second = setSubject({ user: 'user-2', team: null });
  waiting.get('user-2')!('basic');
  await second;
  waiting.get('user-1')!('premium');
  await first;
  expect(getView()).toMatchObject({ plan: 'basic', isLoading: false });
});
