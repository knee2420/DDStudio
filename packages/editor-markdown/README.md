# editor-markdown

Markdown 편집기 엔진 (Tiptap 3 위). 출구는 둘입니다.

- `editor-markdown`: 화면 없이 쓰는 편집기와 Markdown 변환 (`createEditor`, `hasUnknownContent`, `editorExtensions`, `contribExtensions`, `parseMarkdown`, `serializeMarkdown`, `findRanges`, `readMarkdown`, `getMarkers`, `MARKER_KINDS`, `getProperties`, `readFrontmatter`, `writeFrontmatter`)
- `editor-markdown/react`: 편집 화면 (`EditorView`, `contribViewExtensions`)과 앱이 둘레에 놓는 화면 (`PropertiesView`, `DocumentOutline`, `MarkerNotes`, `FindReplacePanel`, `WordCount`)

모양(CSS)은 `editor-markdown/react`에 함께 옵니다. 앱은 `:root`에 `--dd-` 토큰을 적어 바꿉니다. 토큰 목록은 `src/browser/tokens.css`입니다.

```tsx
const extensions = contribViewExtensions(services); // 문서를 열 때 한 번
<EditorView markdown={markdown} extensions={extensions} onChange={save} onReady={setEditor} />
```

지금 내용은 `editor.getMarkdown()`으로 읽습니다. 파일이 바깥에서 바뀌면 `editor.commands.updateMarkdown(markdown)`으로 넘깁니다. 달라진 부분만 고치고 `onChange`는 부르지 않습니다.

함께 고칠 때는 `EditorView`와 `createEditor`에 `collaboration`을 넘깁니다. 사람은 화면으로, 에이전트는 화면 없이 같은 문서를 고칩니다. 이 버전이 모르는 내용이 있으면 고치기를 멈추고 그 내용을 지킵니다 (`hasUnknownContent`).

`MarkerNotes`는 편집기와 함께 `position: relative`인 요소로 감쌉니다.

파일, 문서 목록, 사용자처럼 편집기가 모르는 것은 앱이 `services`(`EditorServices`)로 넣어 줍니다. 문서 사이트의 시작하기 > 코어에 목록이 있습니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter editor-markdown dev:page` | 문서 사이트(라이브 데모 + 위키) 띄우기 |
| `pnpm --filter editor-markdown test` | 왕복·기능·폴더 검사(Node), 편집 화면 검사(Chromium) |
| `pnpm --filter editor-markdown lint` | 층 규칙 검사 |
| `pnpm --filter editor-markdown typecheck` | 층별 타입 검사 |

저장소 루트의 `pnpm lint`, `pnpm test`, `pnpm typecheck`, `pnpm deps:check`가 이 검사들을 모두 포함합니다.

## 폴더

```
src/
├ common/                 DOM 없이 도는 코어
│  └ markdown/            읽기, 쓰기, 원문 지키기
├ browser/                편집 화면과 contrib가 함께 쓰는 화면 (완성 목록, 떠 있는 창, 본문 밖 화면의 바깥 요소)
├ contrib/<기능>/
│  ├ common/ · browser/   기능의 코어 쪽과 화면 쪽. 층마다 contribution.ts가 하나씩 있다
│  └ test/<불릿>/          불릿마다 테스트, 원본, 문서 페이지
├ editor.all.ts           contrib 조립 목록 (화면 없이)
├ editor.all.browser.ts   contrib 조립 목록 (화면)
├ index.ts                출구 "editor-markdown"
└ react.ts                출구 "editor-markdown/react"
locales/                  메뉴와 버튼의 글자 (ko, en)
test/
├ exports/                export 테스트 (export 하나 = 파일 하나), 시작하기 페이지
├ features/<불릿>/         StarterKit이 주는 기능. 불릿마다 폴더 하나
├ editMarkdown.ts         기능 테스트 도우미 (화면 없이)
├ openEditor.tsx          기능 테스트 도우미 (화면)
└ specExamples.tsx        명세의 예시를 눌러 보는 도우미 (화면)
dev/                      문서 사이트 (groups.ts에 묶음 목록, sampleServices.ts에 앱 대역, agent.ts에 에이전트 대역)
                          처음 화면은 "에디터 체험": 모든 기능을 담은 sample.md를 편집기로 띄운다
```

불릿은 "DDStudio 에디터 기능" 아웃라인의 기능 하나입니다. 불릿 폴더에는 다음을 둡니다.

| 파일 | 내용 |
|---|---|
| `demo.ts` | 묶음, 순서, 제목, 설명 |
| `spec.ts` | 블록의 명세. Tiptap의 자리(`addCommands`, `addKeyboardShortcuts` …)마다 표 하나. 지금은 `heading`, `bulletList`에만 있다. `testExamples(spec)`이 적힌 예시를 실제로 눌러 본다 |
| `doc.md` | 페이지 설명 |
| `roundtrip.md` | 읽고 다시 써도 같아야 하는 원본. 라이브 데모의 처음 내용 |
| `<불릿>.test.ts` | 화면 없이 도는 테스트 |
| `<불릿>.browser.test.tsx` | 화면 테스트 (화면이 있을 때만) |

### 기능 추가하기

기능 하나는 묶음 하나입니다. 이 묶음이 노드, 명령, 메뉴 항목을 한꺼번에 등록합니다.

1. `contrib/<기능>/common/contribution.ts`: `Contribution` (`extensions`, `menuItems`). 화면 없이도 되는 것은 모두 여기에 둔다.
2. `contrib/<기능>/browser/contribution.ts`: `ViewContribution`. 화면이 있을 때만. 이름이 같은 확장은 common 것을 대신한다.
3. `editor.all.ts`와 `editor.all.browser.ts` 목록에 한 줄씩 적는다.
4. `contrib/<기능>/test/<불릿>/`에 아래 표의 파일을 둔다.

문서를 바꾸는 일은 common의 명령으로 만들고, 화면은 그 명령을 부릅니다. 그래야 에이전트도 같은 일을 할 수 있습니다.

### contrib 구성

함께 바뀌는 불릿을 한 폴더에 둡니다.

| 묶음 | 폴더 | common | browser |
|---|---|---|---|
| 블록 | `frontmatter` | `frontmatter`, `propertyKind`, `FrontmatterEditing` | `PropertiesView` |
| | `callout` | `Callout` | `CalloutView` |
| | `codeBlock` | `CodeBlock` | `CodeBlockView` |
| | `math` | `InlineMath`, `BlockMath` | `MathView` |
| | `diagram` | `Diagram` | `DiagramView`, `drawDiagram` |
| | `footnote` | `Footnote` | CSS만 |
| | `columns` | `Columns` | `ColumnDragging` |
| | `tabs` | `Tabs` | `TabsView` |
| | `syncedBlock` | `SyncedBlock`, `SyncedSource` | `SyncedBlockView` |
| | `tableOfContents` | `TableOfContents`, `TableOfContentsBlock` | `TableOfContentsView`, `DocumentOutline` |
| 목록 | `taskList` | `TaskList` | CSS만 |
| 표 | `table` | `Table`, `tableMarkdown` | `TableControls`, `TableAddRow`, `TableAddColumn` |
| 미디어 | `image` | `Image` | `ImageView`, `ImageCropper` |
| | `media` | `Pdf`, `Video`, `Youtube`, `Audio` | `MediaView` |
| | `webEmbed` | `Bookmark`, `Embed` | `WebEmbedView` |
| 참조 | `wikilink` | `Wikilink` | `WikilinkCompletion` |
| | `documentEmbed` | `DocumentEmbed` | `DocumentEmbedView` |
| | `hashtag` | `Hashtag` | `HashtagCompletion` |
| | `mention` | `Mention`, `DateMention` | `MentionCompletion` |
| 메뉴 | `slashMenu` | | `SlashMenu` |
| | `selectionMenu` | | `SelectionMenu` |
| | `blockHandle` | | `BlockHandle`, `BlockMenu` |
| Marker | `marker` | `Marker` | `MarkerDecorations`, `MarkerCard`, `MarkerNotes` |
| 선택과 이동 | `blockEditing` | `BlockCommands` | `BlockSelecting` |
| | `find` | `FindReplace` | `FindReplacePanel` |
| | `paste` | | `HtmlPaste`, `FilePaste` |
| 검토 | `suggestions` | `SuggestedEdits` | `SuggestionCard` |
| | `wordCount` | `CharacterCount` | `WordCount` |

### CSS

화면 파일 옆에 같은 이름으로 둡니다. `CalloutView.tsx`는 `calloutView.css`를 마지막 `import`로 가져옵니다. 화면 파일이 없는 기능은 `browser/contribution.ts`가 가져옵니다.

`src/browser`의 둘은 `react.ts`가 가장 먼저 읽습니다.

- `tokens.css`: 색, 글꼴, 크기
- `shared.css`: 여러 화면이 함께 쓰는 버튼과 입력, 떠 있는 화면. 버튼이나 입력이 든 바깥 요소에 `dd-controls`를 붙이면 같은 모양이 됩니다.

### 블록의 기준

무엇이 블록인지는 `common/blocks.ts` 한 곳에서 정하고, 고른 상태는 `common/blockSelection.ts`, 넣고 빼기는 `common/editBlocks.ts`를 씁니다. 블록을 다루는 기능은 노드 종류를 직접 따지지 않고 이 셋을 부릅니다.

## 관리 규정

어기면 검사가 실패합니다.

| 규정 | 검사 |
|---|---|
| `common`은 DOM을 쓰지 않는다 | `typecheck` (common용 tsconfig에 DOM 타입 없음) |
| `common`은 `browser`를 가져오지 않는다 | `lint` |
| 화면 글자(`locales/`)는 `browser/messages.ts`만 읽는다. common은 이름의 타입만 쓴다 | `lint` |
| `common` 층(`common`, contrib의 `common`, `editor.all.ts`, `index.ts`)은 화면 라이브러리(react, react-dom, @tiptap/react)를 쓰지 않는다 | `lint` |
| 코어는 contrib를 모른다. contrib를 모으는 곳은 `editor.all.ts`와 `editor.all.browser.ts`뿐이다. 출구는 앱이 따로 쓰는 것만 골라 내보낸다 | `lint` |
| contrib 폴더의 층마다 `contribution.ts`가 있고 조립 목록에 올라 있다 | `test` |
| 명령은 `dispatch`가 없으면(`can()`으로 묻기만 하면) 아무것도 바꾸지 않는다. 새 명령은 `test/commands.test.ts`에 한 줄 적는다 | `test` |
| CSS는 쓰는 화면 파일 옆에 두고, 그 파일이 가져온다 | `test` |
| 색과 글꼴은 `browser/tokens.css`에만 적는다 | `test` |
| contrib끼리 서로 가져오지 않는다 | `lint` |
| `src`는 `dev/`, `test/`, 문서·스타일 원본을 가져오지 않는다 | `lint` |
| `src` 안의 파일은 정해진 층 중 하나에 속한다 | `lint` |
| 다른 패키지·앱은 출구로만 가져온다. 상대 경로로 남의 폴더에 들어가지 않는다 | `lint` (저장소) |
| 패키지는 앱을 가져오지 않는다. 서로 물고 도는 가져오기를 만들지 않는다 | `lint` (저장소) |
| 테스트는 앱처럼 출구(`src/index.ts`, `src/react.ts`)로만 가져온다. 내부 파일을 직접 가져오지 않는다 | `lint` |
| 불릿 폴더마다 `demo.ts`, `doc.md`, `roundtrip.md`와 폴더 이름의 테스트가 있다 | `test` |
| 페이지의 묶음은 `dev/groups.ts`에 있는 것만 쓴다 | `typecheck` |
| `roundtrip.md`는 읽고 다시 쓰면 원본과 같다 (끝 줄바꿈은 하나) | `test` (폴더를 추가하면 자동 포함) |
| 의존성은 정확한 버전으로 고정한다. peerDependencies만 범위로 둔다 | `deps:check` |
| `@tiptap/*`는 모두 같은 버전이다 (루트 `.syncpackrc.json`의 한 줄) | `deps:check` |
| ProseMirror는 한 벌만 설치된다 | `deps:check` |

검사로 막을 수 없어 사람이 지키는 것:

- 화면은 앱이 따로 배치할 것만 export한다. 편집기 안에서 커서나 글자를 따라다니는 화면은 내부에 둔다.
- export를 추가하면 `test/exports/`에 그 이름의 테스트 파일을 추가한다. 둘레에 놓는 화면은 그 불릿 폴더에서 테스트한다. export하지 않는 contrib는 그 확장을 꽂은 편집기로 테스트한다.
- `doc.md`에는 설치된 코드에서 확인한 값(입력 규칙, 단축키, 기본 설정, Markdown 표기)만 적는다.
- 확장을 추가하거나 바꾸면 그 불릿 폴더의 `doc.md`, `roundtrip.md`, 테스트와 `dev/sample.md`를 같은 단계에서 고친다. 새 노드나 서식이 `sample.md`에 없으면 `test`가 실패한다.
- 묶음, 페이지 제목, 순서는 "DDStudio 에디터 기능" 아웃라인과 같게 둔다.
- 의존성을 설치하거나 빼면 설계 문서의 `실제 설치 리스트`와 `초기 구성` 태그를 같은 단계에서 맞춘다.

## 저장 표기

Tiptap 표기 하나로 통일합니다. 다른 편집기의 표기를 섞지 않습니다. 옮길 일이 있으면 변환을 따로 둡니다.

1. Markdown에 있는 것은 그대로 쓴다.
2. Tiptap 확장이 있으면 그 확장과 표기를 그대로 쓴다.
3. 없으면 확장은 만들되 표기는 Tiptap의 세 가지로만 적는다 (`common/markdown/tiptapNotation.ts`).

| 모양 | 표기 | 쓰는 기능 |
|---|---|---|
| 안에 블록을 담는 것 | `:::이름 {키="값"}` … `:::` | `callout`, `columns`, `column`, `tabs`, `tab`, `syncedSource` |
| 안이 빈 블록 | `:::이름 {키="값"} :::` | `youtube`, `audio`, `video`, `pdf`, `bookmark`, `embed`, `toc`, `documentEmbed`, `syncedBlock` |
| 문장 안 | `[이름 키="값"]` | `@`(멘션), `wikilink`, `date`, `tag` |

Tiptap에 표기가 없어서 다르게 적는 것은 다음뿐입니다.

| 기능 | 표기 |
|---|---|
| 속성 | YAML frontmatter |
| 헤더 열, 병합, 색이 있는 표 | HTML `<table>`. 셀 색은 `data-color="yellow"`처럼 이름 |
| 각주 | `[^1]` |
| 수식 | `$글자$`, `$$` 블록 (Tiptap 확장의 표기) |
| 도표 | 언어가 `mermaid`인 코드 블록 (GitHub, Obsidian과 같다) |
| 제안 | `{++추가++}`, `{--삭제--}` |

`[[문서]]`, `![[문서]]`, `#태그`, `@이름`, `[!note]`는 입력할 때만 쓰는 줄임말입니다.
