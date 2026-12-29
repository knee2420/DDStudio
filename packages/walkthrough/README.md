# walkthrough

처음 쓰는 사람에게 단추를 하나씩 짚어 줍니다. 짚은 단추를 사람이 직접 눌러 보면 다음으로 넘어갑니다.

```tsx
<Walkthrough
  tour={{ id: 'first', title: '처음 안내', steps: [
    { id: 'files', target: '[data-tour="files"]', title: '파일', body: '작업 폴더의 문서가 여기 있습니다.' },
    { id: 'new', target: '[data-tour="new"]', title: '새 문서', body: '눌러 보세요.', advance: 'click' },
  ] }}
  onClose={(how) => …} // 'finished' 또는 'skipped'
/>
```

| 칸 | 뜻 |
|---|---|
| `target` | 짚을 것의 CSS 선택자. 비우면 화면 가운데에 띄운다 |
| `advance` | `next`(기본)는 「다음」을 눌러서, `click`은 짚은 것을 눌러서 넘어간다 |
| `before` | 그 단계를 보이기 전에 할 일. 칸을 여는 데 쓴다 |

## 규칙

- 짚은 것 말고는 어둡게 덮지만, 짚은 것은 그대로 눌린다.
- 짚을 것이 3초(짚은 것을 눌러 넘어온 때는 15초) 안에 나타나지 않으면 그 단계를 건너뛴다. 화면이 바뀌어도 안내가 멈추지 않는다.
- `Esc`는 그만두기, 왼쪽과 오른쪽 화살표는 앞뒤다. 글을 쓰는 칸에서는 화살표를 가로채지 않는다.
- 창 크기나 자리가 바뀌면 따라간다.
- 봤는지는 기억하지 않는다. 앱이 `onClose`를 받아 적는다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter walkthrough dev:page` | 스토리북 열기 (5202) |
| `pnpm --filter walkthrough test` | Node와 Chromium 테스트 |
