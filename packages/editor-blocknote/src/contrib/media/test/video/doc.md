## 들어 있는 것

- 파일: BlockNote의 `video`
- YouTube: `youtube`. BlockNote의 사용자 블록 API로 만들었습니다.

## 쓰는 법

- `/비디오`: 파일을 올리거나 파일 주소를 씁니다.
- `/YouTube`: 보는 페이지의 주소를 씁니다.
- 파일 끌어 놓기

## Markdown 표기

- YouTube: `:::youtube {src="주소" width="640" height="480" start="0"} :::` (Tiptap 표기)
- 파일: `:::video {src="파일.mp4"} :::`
- Vimeo 같은 그 밖의 웹 영상은 임베드로 넣습니다.

## BlockNote에 없는 것

- YouTube 주소를 붙여 넣어 바로 영상으로 바꾸기. 링크가 됩니다.

## 저장되지 않는 것

- 파일의 이름, 캡션, 너비

## 알아 둘 것

- YouTube는 「영상 열기」를 눌러야 띄우고, 「닫기」를 누르면 걷습니다. 연 상태는 저장하지 않습니다.
- 예제의 `영상.mp4`는 실제 파일이 없어서 빈 재생 화면이 나옵니다.
- YouTube의 주소를 바꾸려면 지우고 다시 넣습니다.
