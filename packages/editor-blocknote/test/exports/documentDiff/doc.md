## 하는 일

`DocumentDiffView`는 달라진 문서를 편집기의 원래 모양 그대로 보입니다. 화면(pane)이 둘이면 나란히, 하나면 통합입니다.

- 무엇이 달라졌는지는 스스로 찾지 않습니다. 앱의 비교 엔진이 원문의 줄 번호로 알려 줍니다.
- 나란히 놓으면 짝이 되는 블록이 같은 높이에서 시작합니다. 상대편에만 있는 자리는 빗금입니다.
- 표는 바뀐 칸만 칠하고, 통합에서는 지운 글자를 제자리에 함께 보입니다.
- 닫힌 탭과 토글 안이 달라졌으면 펼쳐 보입니다.

## 쓰는 법

```tsx
<DocumentDiffView panes={panes} extensions={contribViewExtensions(services)} compareWords={compareWords} />
```

문서 속성은 `PropertiesDiffView`를 `above`에 넣습니다. 변경마다 놓을 단추는 `action`이 그립니다.
