## 들어 있는 것

- `pdf`: BlockNote의 사용자 블록 API로 만들었습니다. 파일 창은 BlockNote의 것입니다.

## 쓰는 법

- `/PDF`, 파일 끌어 놓기

## Markdown 표기

- `:::pdf {src="파일.pdf"} :::` (Tiptap 표기)
- 너비, 높이, 처음 여는 쪽: `:::pdf {src="파일.pdf" width="520" height="360" page="3"} :::`

## 저장되지 않는 것

- 파일의 이름, 캡션, 읽으며 넘긴 쪽

## 알아 둘 것

- 앱이 `renderPdf`를 넣으면 앱의 뷰어로 그립니다.
- 넣지 않았거나 웹 주소이면 Chromium의 PDF 보기로 그립니다. Electron 창에서는 `plugins` 설정을 켜야 합니다.
