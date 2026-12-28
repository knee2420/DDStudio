# navigator

트리, 팔레트, 검색 화면입니다. 내용은 Provider가 대므로 파일, 대화, 변경 목록 어디에든 씁니다. 다른 엔진 패키지를 가져오지 않고, 앱이나 스토리북이 이어 줍니다.

| 출구 | 내용 |
|---|---|
| `.` | `TreeProvider`·`PaletteProvider`·`SearchProvider` 계약, `createTreeStore`, 이름 맞추기. React 없음 |
| `./react` | `TreeView`, `Palette`, `SearchView` |
| `./files` | `filesystem` 모양의 포트를 트리·파일 열기·본문 검색에 잇는 어댑터 |
| `./testkit` | `createMemoryTreeProvider`, `findTreeProviderProblems`(직접 만든 Provider가 계약을 지키는지 검사) |

```tsx
import { createFileTreeProvider } from 'navigator/files';
import { TreeView } from 'navigator/react';

const provider = createFileTreeProvider(files); // 화면이 다시 그려질 때마다 새로 만들지 않는다
<TreeView provider={provider} label="파일" onOpen={(item) => open(item.id)} />;
```

- `rename`·`move`가 없는 Provider를 주면 그 조작은 화면에서 빠집니다.
- 이름을 바꿔 id가 달라지면 `IdMap`을 돌려주세요. 펼침과 선택이 따라갑니다.
- `marks`에 항목 id마다 색·글자·설명을 주면 이름 색이 바뀌고 줄 끝에 글자가 붙습니다. 위 폴더에는 점이 저절로 붙습니다. 안이 한 가지 색이면 그 색, 섞였으면 노란색입니다. Provider에 `getAncestors`가 있어야 합니다.
- `TreeView`는 높이가 정해진 상자 안에 넣습니다. 보이는 줄만 그리기 때문입니다.
- 팔레트는 단축키를 직접 듣지 않습니다. 앱이 열고 닫습니다.
- `./files`의 본문 검색은 파일을 차례로 읽습니다. 파일이 많으면 `search-index` 패키지로 찾는 `SearchProvider`를 넣습니다. 앱이 그렇게 씁니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter navigator dev:page` | 스토리북 열기 (5183) |
| `pnpm --filter navigator test` | Node와 Chromium 테스트 |
| `pnpm --filter navigator typecheck` / `lint` | 타입 / 층 규칙 검사 |
