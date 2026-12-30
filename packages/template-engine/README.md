# template-engine

문서 틀을 읽고, 모양을 검사하고, 만들 파일을 냅니다. 화면도 파일 읽기도 없습니다. 틀은 맨 위 `templates/` 폴더에 있습니다.

```ts
const { kits, problems } = readKits(files);          // { 'game-kit/kit.json': '…', … }
const template = findTemplate(kits, 'game-kit/gdd');
const missing = checkValues(template, values);       // 못 채운 입력 항목
const made = createDocuments(template, values, { today: '2026-12-29' });
made[0]; // { path: '모래성.md', text: '…' }
```

## 틀의 폴더

```
templates/
  game-kit/
    kit.json          묶음의 이름과 순서
    gdd/
      template.json   입력 항목, 만들 파일, 지침, 다 됐는지의 기준
      files/          만들 파일의 원본
      guide/          에이전트가 읽는 작성 지침
```

`template.json`

| 칸 | 뜻 |
|---|---|
| `title`, `description`, `version` | 이름, 한 줄 설명, 고칠 때마다 올리는 번호 |
| `inputs` | 사람에게 물을 것. `text`, `longText`, `choice`, `date` |
| `files` | `{ from, to }`. `to`에도 입력값을 쓸 수 있다. `when`에 적은 입력값이 있을 때만 만들게 할 수 있다 |

앱이 칸을 더할 수 있다. 더하지 않은 칸이 적혀 있으면 잘못된 틀로 알린다. 우리 앱은 작성 지침(`guide`), 다 됐는지의 기준(`criteria`), 영역 메모(`sectionNotes`)를 이렇게 더한다. 본보기는 `dev/guidedTemplates.ts`에 있다.

```ts
const extra = defineTemplateExtra({ shape: { criteria: z.array(z.string()).default([]) }, read: ({ criteria }) => ({ criteria }) });
readKits(files, { extra }).kits[0].templates[0].criteria;
```

## 원본에 쓰는 표기

| 표기 | 나오는 것 |
|---|---|
| `{{이름}}` | 입력값. `{{today}}`는 오늘 |
| `{{#이름}}…{{/이름}}` | 값이 있을 때만 |
| `{{^이름}}…{{/이름}}` | 값이 없을 때만 |

## 규칙

- 입력값 안의 `{{ }}`는 다시 풀지 않는다.
- 만들 파일의 이름에서 쓸 수 없는 글자는 뺀다. 폴더 밖으로 나가는 이름은 틀을 읽을 때 막는다.
- 만든 Markdown 문서의 속성에 `template: 묶음/틀@번호`를 적는다. 에이전트는 이것으로 지침을 찾고, `isOutdated`는 틀이 그 뒤에 바뀌었는지 알려 준다.
- 틀 하나가 잘못돼도 나머지는 읽는다. 잘못된 것은 `problems`에 까닭과 함께 담는다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter template-engine dev:page` | 스토리북 열기 (5201) |
| `pnpm --filter template-engine test` | Node와 Chromium 테스트 |
