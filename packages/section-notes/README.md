# section-notes

글의 한 자리에 붙는 메모입니다. 그 자리에 쓸 글의 자료와 지침을 모아 두고, 체크한 자료만으로 글을 짓게 합니다. 어느 편집기인지, 어느 요금제인지는 모릅니다.

```tsx
<NotesProvider host={host}>
  <NotesPanel open={notes} resolved={done} look={look} onLook={setLook} onAdd={add} onJump={jump} hint="…" />
  <NotePopup note={note} number={1} isSaved onEnlarge={…} onClose={…} />
</NotesProvider>
```

| 입구 | 있는 것 |
|---|---|
| `section-notes` | 메모의 모양(`SectionNote<앱의 앵커>`), 앱이 채울 약속(`NotesHost`), 규칙. React가 없어 본체에서도 쓴다 |
| `section-notes/react` | 목록과 카드(`NotesPanel`), 글 위에 뜨는 창의 안쪽(`NotePopup`) |
| `section-notes/styles.css` | 스타일 |

## 누가 무엇을 하나

| 패키지 | 앱 |
|---|---|
| 자료를 묶고 체크하기 | 자료가 오는 곳(`sourcePlaces`)을 정하고, 거기서 찾아 오기 |
| 불릿 지침과 자료 칩 | 저장, 완료, 삭제 |
| 이름 짓기, 지은 글의 기록 | 본문의 번호와 창의 자리 |
| 모델에 건넬 만큼만 자료 고르기 | 모델에게 건넬 부탁의 글, 모델 부르기, 본문에 넣기, 요금제 확인 |

## 규칙

- 자료는 처음에 모두 켜져 있고, **끈 것만** 적어 둔다(`excluded`).
- 「자료 추가」로 더한 것은 목록에만 들어가고 지침은 건드리지 않는다.
- 지침은 `- `로 시작하는 줄이고, 자료는 `@[이름](ref:번호)`로 끼어 있다.
- 고칠 때마다 `host.edit`를 부른다. 언제 저장할지는 앱이 정한다.
- 앵커는 앱의 것이다. 패키지는 내용을 보지 않고 그대로 돌려준다.
- `host.canEdit`가 거짓이면 적어 둔 것을 읽기만 한다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm --filter section-notes dev:page` | 스토리북 열기 (5203) |
| `pnpm --filter section-notes test` | Node와 Chromium 테스트 |
