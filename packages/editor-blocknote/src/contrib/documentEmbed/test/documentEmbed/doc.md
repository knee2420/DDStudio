## 들어 있는 것

- `documentEmbed`: BlockNote의 사용자 블록 API로 만들었습니다.

## 쓰는 법

- 빈 줄에서 `![[`: 문서 목록이 뜹니다. `![[문서#제목]]`을 끝까지 쳐도 됩니다.
- 위쪽의 이름을 누르면 문서를 엽니다.

## Markdown 표기

- `:::documentEmbed {target="문서" heading="제목"} :::` (Tiptap 표기)

## 알아 둘 것

- 원본이 바뀌면 따라 바뀌려면 앱이 `watchDocument`를 넣어 주어야 합니다.
- 넣은 문서 안에 또 넣은 문서는 두 겹까지 펼칩니다.
