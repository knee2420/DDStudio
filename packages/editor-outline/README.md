# editor-outline

불릿으로 쓰는 아웃라인 편집기입니다. 옵시디언용 Gaeddong Outliner에서 옮겨 왔고, 같은 `.outline` 파일을 읽고 씁니다. 다른 엔진 패키지를 가져오지 않으며, 저장·링크 열기·파일 보관은 앱이 이어 줍니다.

| 출구 | 내용 |
|---|---|
| `.` | 편집 규칙(`applyPatch` 등), 파일 읽기·쓰기(`parseOutline`, `serializeOutline`), `createOutlineModel`, `createOutlineEditorStore`. React 없음 |
| `./react` | `OutlineEditor`와 앱이 채우는 `OutlineHost` |

```tsx
import { createOutlineEditorStore, createOutlineModel, parseOutline, serializeOutline } from 'editor-outline';
import { OutlineEditor } from 'editor-outline/react';

const opened = parseOutline(text);
if (!opened.success) return showProblem(opened.reason);

const model = createOutlineModel(opened.document); // 문서마다 하나
const store = createOutlineEditorStore(model); // 화면(탭)마다 하나
model.subscribe(() => save(serializeOutline(model.getDocument())));

<OutlineEditor model={model} store={store} host={{ openLink, findLinks, files }} />;
```

| 층 (`src/`) | 맡는 일 |
|---|---|
| `core` | 불릿 트리와 그것을 고치는 규칙. 외부 모듈 없음 |
| `file` | `.outline` 파일의 모양 확인 |
| `session` | 열린 문서, 되돌리기, 초점·선택·들어간 자리 |
| `ui` | 화면 |

- `OutlineEditor`는 높이가 정해진 상자 안에 넣습니다. 보이는 줄만 그리기 때문입니다.
- `host`는 늘 같은 객체를 넘깁니다. 주지 않은 일(파일 붙이기, 내보내기 등)은 화면에서 빠집니다.
- 에이전트나 앱이 고칠 때는 `store.getState().applyPatch([...])`를 부릅니다. 한 번 부른 것은 한 번에 되돌아갑니다.
- 밖에서 파일이 바뀌면 `model.replace(document)`를 부릅니다. 되돌리기 기록은 비워집니다.
- 파일의 모르는 칸은 지우지 않습니다. 열었다가 그대로 저장하면 글자가 바뀌지 않습니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter editor-outline dev:page` | 스토리북 열기 (5184) |
| `pnpm --filter editor-outline test` | Node와 Chromium 테스트 |
| `pnpm --filter editor-outline typecheck` / `lint` | 타입 / 층 규칙 검사 |
