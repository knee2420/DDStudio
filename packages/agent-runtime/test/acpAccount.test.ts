import { expect, it } from 'vitest';
import { FakeAccountAgent } from '../dev/fakeAccountAgent';
import { createAgentRuntime } from '../src/index';
import { createAcpProvider, inspectAcpAccount, signInAcpAccount, signOutAcpAccount } from '../src/providers/acp/index';

const signal = () => new AbortController().signal;

it('로그인을 부탁하고, 상태를 보고, 끊는다', async () => {
  const fake: FakeAccountAgent = new FakeAccountAgent('browser', () => fake.asking!.finish(true));
  const options = { connect: fake.connect };
  expect(await inspectAcpAccount(options)).toEqual({ state: 'needs_login', accounts: [], canSignOut: true, methods: [{ kind: 'agent', id: 'browser', name: '브라우저로 로그인', description: '구독 계정으로 들어갑니다' }] });
  expect(await signInAcpAccount(options, 'browser', signal())).toMatchObject({ state: 'ready', accounts: [{ label: '시험용 구독', isActive: true, email: 'garam@example.test' }] });
  expect(await signOutAcpAccount(options)).toMatchObject({ state: 'needs_login' });
  expect(fake.heard).toEqual(['authenticate', 'logout']);
});
it('거절하거나 그만두면 로그인되지 않는다', async () => {
  const refusing: FakeAccountAgent = new FakeAccountAgent('browser', () => refusing.asking!.finish(false));
  await expect(signInAcpAccount({ connect: refusing.connect }, 'browser', signal())).rejects.toThrow();
  const abort = new AbortController();
  const waiting = new FakeAccountAgent('browser', () => abort.abort());
  await expect(signInAcpAccount({ connect: waiting.connect }, 'browser', abort.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(waiting.isSignedIn).toBe(false);
});
it('터미널 방법은 authenticate로 부탁하지 않고, 종료 코드로 안다', async () => {
  const fake = new FakeAccountAgent('terminal');
  const seen: unknown[] = [];
  let exitCode = 1;
  const options = { connect: fake.connect, runInTerminal: async (extra: unknown) => (seen.push(extra), (fake.isSignedIn = exitCode === 0), exitCode) };
  await expect(signInAcpAccount(options, 'terminal', signal())).rejects.toThrow('종료 코드 1');
  exitCode = 0;
  expect(await signInAcpAccount(options, 'terminal', signal())).toMatchObject({ state: 'ready' });
  expect(seen[0]).toEqual({ args: ['login'], env: { FAKE_LOGIN: '1' } });
  expect(fake.heard).toEqual([]);
  // 터미널을 열 수 없는 앱에는 그 방법이 오지 않는다
  expect((await inspectAcpAccount({ connect: fake.connect })).methods).toEqual([]);
});
it('상태를 알려 주지 않는 에이전트는 대화를 열어 보고 안다', async () => {
  const fake = new FakeAccountAgent('old');
  expect(await inspectAcpAccount({ connect: fake.connect })).toEqual({ state: 'needs_login', accounts: [], methods: [], canSignOut: false });
  fake.isSignedIn = true;
  expect(await inspectAcpAccount({ connect: fake.connect })).toMatchObject({ state: 'ready' });
  await expect(signOutAcpAccount({ connect: fake.connect })).rejects.toThrow('로그아웃할 수 없습니다');
});
it('로그인하지 않고 일을 맡기면 auth_failed로 끝난다', async () => {
  const fake = new FakeAccountAgent('browser');
  const events = [];
  for await (const event of createAgentRuntime({ providers: [createAcpProvider({ connect: fake.connect })] }).run({ providerId: 'acp', sessionId: 's', prompt: '질문' }).events) events.push(event);
  expect(events.at(-1)).toMatchObject({ type: 'error', code: 'auth_failed' });
});
