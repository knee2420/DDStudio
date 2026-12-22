## 들어 있는 것

- `columns`, `column`: BlockNote의 사용자 블록 API(`layoutOnly`)로 만들었습니다.
- 명령 `setColumnWidths`

## 쓰는 법

- `/열 2개`, `/열 3개`
- 블록을 끌어 열 안팎으로 옮깁니다.
- 빈 열에서 `Backspace`를 누르면 그 열이 없어지고, 하나만 남으면 열 나누기가 풀립니다.

## Markdown 표기

- 표준 표기가 없어서 `:::columns` 안에 `:::column`으로 씁니다.
- 너비는 `:::column {width="30"}`처럼 비율(%)입니다.

## BlockNote에 없는 것

- 블록을 다른 블록의 옆에 끌어 놓아 열 만들기, 열 사이를 끌어 너비 바꾸기. `@blocknote/xl-multi-column`에 있지만 GPL이거나 유료입니다.
