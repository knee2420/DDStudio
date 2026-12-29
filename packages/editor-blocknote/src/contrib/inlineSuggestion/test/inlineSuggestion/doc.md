## 들어 있는 것

- 명령: `showInlineSuggestion`, `acceptInlineSuggestion('all' | 'word')`, `hideInlineSuggestion`
- `getInlineSuggestion(editor)`: 지금 보이는 제안
- `readWritingPlace(editor)`: 커서 앞뒤의 글. 이어 쓸 글을 부탁할 때 씁니다.

## 단축키

- 모두 받기 `Tab` 또는 `→`, 한 마디만 받기 `Ctrl+→`, 버리기 `Esc`

## 하는 일

- 제안은 문서가 아닙니다. 받기 전에는 저장되지 않습니다.
- 제안과 같은 글자를 치면 그만큼 줄어들고, 다르게 치면 사라집니다.
- 받은 것은 되돌리기 한 번으로 빠집니다.
- 언제 부탁하고 어느 모델이 쓰는지는 모릅니다. 앱이 정합니다.
