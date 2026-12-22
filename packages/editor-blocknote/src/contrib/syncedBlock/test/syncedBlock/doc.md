## 들어 있는 것

- `syncedBlock`, `syncedSource`: BlockNote의 사용자 블록 API로 만들었습니다.

## 쓰는 법

- 블록의 `⋮⋮` 메뉴에서 "동기화 블록으로 복사"를 누르고 다른 문서에 붙여 넣습니다.

## Markdown 표기

- 원본: `:::syncedSource {#id}` … `:::`
- 넣은 곳: `:::syncedBlock {target="문서" block="id"} :::` (둘 다 Tiptap 표기)

## 알아 둘 것

- 앱이 `readDocument`와 `writeDocument`를 넣어 주어야 합니다. `writeDocument`가 없으면 읽기 전용입니다.
- 고치기를 멈추고 0.4초 뒤에 원본에 저장합니다. 원본의 나머지 글자는 건드리지 않습니다.
- 같은 문서의 블록을 넣으면 보기만 합니다.
- 고른 블록만 원본이 됩니다. 목록의 항목에서 누르면 그 항목만 감싸고 목록은 나뉩니다.
