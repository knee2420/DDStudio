# auth

**우리 제품에** 누가 로그인했는지를 맡는 패키지입니다. 무엇을 할 수 있는지(요금제)는 모릅니다. 사람이 가진 AI 계정을 잇는 일은 `agent-runtime/providers/acp`가 합니다.

```ts
import { createAuthSession } from 'auth';
import { listenOnLoopback } from 'auth/node';
import { createOidcProvider } from 'auth/providers/oidc';

const session = createAuthSession({
  store,                                   // 잠가서 간직하는 곳. 앱이 넣어 준다
  provider: createOidcProvider({
    issuer, clientId, toIdentity,
    openBrowser: (url) => shell.openExternal(url),
    listen: () => listenOnLoopback({ title: '앱 이름', message: '앱으로 돌아가세요.' }),
  }),
});
await session.restore();                   // 앱을 켤 때. 인터넷이 없어도 된다
await session.signIn();
await session.getAccessToken();            // 기한이 가까우면 새로 받아서 준다
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 지금 상태, 바뀔 때 알기 | `getState()`, `subscribe(listener)` |
| 들어가기, 그만두기, 나가기 | `signIn()`, `cancelSignIn()`, `signOut()` |
| 이름과 이메일 고치기 | `canUpdateProfile`, `updateProfile({ name, email })`. 로그인 방식이 받아 줄 때만 된다 |
| 서버에 보낼 토큰 | `getAccessToken()` |
| 서버 없이 개발하기 | `createLocalProvider` (`auth/providers/local`) |
| 새 로그인 방식 | `src/providers`에 폴더 하나. `testkit`의 시험을 모두 통과해야 한다 |

## 알아 둘 것

- **상태에는 토큰이 없습니다.** `getAccessToken()`으로만 나옵니다. 화면에 넘기지 않습니다.
- **인터넷이 끊긴 것은 로그아웃이 아닙니다.** 서버가 끊었다고 답할 때만 `reason: 'expired'`로 나갑니다.
- **나가기는 언제나 됩니다.** 이 컴퓨터에서 먼저 지우고, 서버에는 그다음에 알립니다.
- 간직하지 못하면 `isRemembered: false`입니다. 이번에는 쓸 수 있고, 다시 켜면 로그인해야 합니다.
- 브라우저 로그인은 PKCE를 쓰고, 돌아오는 자리는 `127.0.0.1`에만 엽니다. `state`가 다른 주소는 받지 않습니다.
- 로그인 서버는 아직 고르지 않았습니다. 돌아오는 자리의 번호는 그때그때 달라서, `127.0.0.1`의 아무 번호나 받아 주는 서버여야 합니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter auth dev:page` | 스토리북 열기 (5193) |
| `pnpm --filter auth test` | Node와 Chromium 테스트 |
| `pnpm --filter auth typecheck` / `lint` | 타입 / 층 규칙 검사 |
