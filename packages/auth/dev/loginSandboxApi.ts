import { devApi } from 'dev-book/server';
import { AuthError, createAuthSession, type AuthSession } from '../src/index';
import { listenOnLoopback } from '../src/node';
import { createOidcProvider } from '../src/providers/oidc/index';
import { decide, startFakeIssuer, type FakeIssuer } from './fakeIssuer';

export interface LoginSnapshot {
  state: ReturnType<AuthSession['getState']>;
  /** 브라우저로 연 주소 */
  url: string | null;
  /** 브라우저에 마지막으로 뜬 글 */
  page: string;
  error: string | null;
  tokenRequests: number;
  alive: number;
}
interface Room {
  issuer: FakeIssuer;
  session: AuthSession;
  url: string | null;
  page: string;
  error: string | null;
}

/** 가짜 로그인 서버와 진짜 돌아오는 자리를 Node에서 켜고, 스토리북이 흔들게 한다 */
export const loginSandboxApi = () =>
  devApi({
    base: '/api/login',
    create() {
      const rooms = new Map<string, Promise<Room>>();
      const open = async (): Promise<Room> => {
        const issuer = await startFakeIssuer({ lifeSeconds: 30 });
        let saved: string | null = null;
        const room = { issuer, url: null, page: '', error: null } as unknown as Room;
        room.session = createAuthSession({
          store: { read: async () => saved, write: async (value) => void (saved = value), clear: async () => void (saved = null) },
          provider: createOidcProvider({
            issuer: issuer.issuer,
            clientId: 'ddstudio-desktop',
            allowHttp: true,
            openBrowser: (url) => void (room.url = url),
            listen: () => listenOnLoopback({ title: 'DDStudio', message: '로그인했습니다. 이 창을 닫고 앱으로 돌아가세요.' }),
            toIdentity: (claims) => ({ userId: String(claims['sub']), name: String(claims['name']), email: String(claims['email']), team: null, role: null }),
          }),
        });
        return room;
      };
      const look = ({ issuer, session, url, page, error }: Room): LoginSnapshot => ({ state: session.getState(), url, page, error, tokenRequests: issuer.control.tokenRequests, alive: issuer.alive() });
      const on = (work: (room: Room, input: any) => unknown) => async (input: { id: string }) => {
        if (!rooms.has(input.id)) rooms.set(input.id, open());
        const room = await rooms.get(input.id)!;
        await work(room, input);
        return look(room);
      };
      const close = async (id: string) => {
        const room = await rooms.get(id);
        rooms.delete(id);
        room?.session.cancelSignIn();
        room?.issuer.close();
      };
      return {
        handlers: {
          look: on(() => undefined),
          signIn: on(async (room) => {
            [room.url, room.page, room.error] = [null, '', null];
            void room.session.signIn().catch((error: unknown) => (room.error = error instanceof AuthError ? error.code : String(error)));
            while (room.url === null && room.error === null) await new Promise((resolve) => setTimeout(resolve, 10));
          }),
          decide: on(async (room, { decision }) => void (room.url && (room.page = await decide(room.url, decision)))),
          /** 로그인 화면이 아닌 곳에서 돌아오는 자리를 찌른다 */
          forge: on(async (room) => {
            const back = new URL(new URL(room.url!).searchParams.get('redirect_uri')!);
            back.search = 'state=forged&code=stolen';
            room.page = `가짜 주소: ${(await fetch(back)).status}`;
          }),
          cancel: on((room) => room.session.cancelSignIn()),
          signOut: on((room) => room.session.signOut()),
          close: ({ id }: { id: string }) => close(id),
        },
        dispose: () => Promise.all([...rooms.keys()].map(close)),
      };
    },
  });
