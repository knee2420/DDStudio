## 들어 있는 것

- `SuggestedEdits` (`@handlewithcare/prosemirror-suggest-changes`), `SuggestionCard`
- 명령: `setSuggesting(true)`, `suggestReplacement({ from, to, text })`, `acceptSuggestion(id)`, `rejectSuggestion(id)`, `acceptAllSuggestions()`, `rejectAllSuggestions()`

## 쓰는 법

- 위의 "제안 모드"를 켜고 고칩니다.
- 제안에 커서를 두면 수락과 거절 버튼이 뜹니다.

## Markdown 표기

- CriticMarkup: 추가 `{++글자++}`, 삭제 `{--글자--}`

## 알아 둘 것

- 서식이나 블록 종류를 바꾼 제안은 이 표기로 쓸 수 없습니다. 편집하는 동안에는 제안으로 남지만, 저장하면 바뀐 결과만 남습니다.
- 코드 블록이나 이미지를 통째로 추가하거나 지운 제안도 표기가 없습니다. 저장하면 추가한 것도 지우려던 것도 그대로 남습니다.
- 제안 모드에서는 수락, 거절, `suggestReplacement`를 다른 고치기와 `chain()`으로 묶지 않습니다. 함께 묶은 고치기는 제안으로 남지 않고 바로 적용됩니다.
