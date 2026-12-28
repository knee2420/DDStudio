# entitlement

요금제로 무엇이 되는지를 **답하는** 패키지입니다. 막는 일은 그 기능을 맡은 쪽이 합니다. 누가 로그인했는지, 요금표에 무엇이 적혔는지는 앱이 넣어 줍니다.

```ts
import { createEntitlements, defineCatalog } from 'entitlement';
import { createFixedProvider } from 'entitlement/providers/fixed';

const catalog = defineCatalog({
  features: ['ai', 'ai.web', 'marking'],   // 물을 수 있는 이름표 전부
  limits: ['vault.count'],
  plans: [                                  // 낮은 것부터. 맨 앞이 바탕
    { id: 'free', features: {}, limits: { 'vault.count': 1 } },
    { id: 'basic', features: { ai: true, marking: true }, limits: { 'vault.count': 5 } },
  ],
});
const entitlements = createEntitlements({ catalog, provider: createFixedProvider({ plan: 'free' }) });
await entitlements.setSubject({ user: 'user-1', team: null });

entitlements.check('ai.web');              // { allowed: false, denial: { code: 'plan.required', needs: 'basic' } }
entitlements.checkLimit('vault.count', 1); // { allowed: false, denial: { code: 'limit.reached', max: 1, needs: 'basic' } }
```

| 하고 싶은 것 | 쓰는 것 |
|---|---|
| 기능이 되는지 | `check(name)` |
| 하나 더 두어도 되는지 | `checkLimit(name, used, add)`. 몇 개인지는 부르는 쪽이 센다 |
| 몇 개까지인지 | `maxOf(name)`. `null`은 제한 없음 |
| 사람이 바뀜, 다시 묻기 | `setSubject(subject)`, `refresh()` |
| 기능 하나만 떼어 제한 | 요금표에 `'ai.web': false` 한 줄. 코드는 그대로 |
| 요금제를 알아 오는 새 방식 | `src/providers`에 폴더 하나. `testkit`의 시험을 모두 통과해야 한다 |

## 알아 둘 것

- **적지 않은 이름표는 바로 위를 따릅니다.** `ai.source.analyze` → `ai.source` → `ai`. 맨 위에도 없으면 막습니다.
- **모르면 막습니다.** 목록에 없는 이름, 적지 않은 개수, 모르는 요금제, 아직 받지 못한 권한은 모두 안 되거나 바탕 요금제입니다.
- **요금제가 내려가도 있던 것은 둡니다.** 더하는 것만 막습니다.
- **팀 규칙은 좁히기만 합니다.** 여는 칸이 아예 없습니다. 팀이 막은 것은 `policy.denied`로 답하고 요금제를 안내하지 않습니다.
- **인터넷이 없으면** 증서의 기한과 봐주는 시간(기본 이레)까지 씁니다. 컴퓨터의 시계를 되돌리면 믿지 않습니다.
- 화면의 글은 없습니다. `denial.code`를 보고 앱이 정합니다.
- 앱을 뜯어고치는 것은 막지 못합니다. 돈이 드는 일은 서버가 한 번 더 봐야 합니다.
- `providers/signed`의 증서 모양은 임시입니다. 서버를 만들 때 맞춥니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter entitlement dev:page` | 스토리북 열기 (5192) |
| `pnpm --filter entitlement test` | Node와 Chromium 테스트 |
| `pnpm --filter entitlement typecheck` / `lint` | 타입 / 층 규칙 검사 |
