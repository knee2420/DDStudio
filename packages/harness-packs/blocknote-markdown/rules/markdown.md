## BlockNote Markdown (.md) 작업 규칙
- 처음 다루는 문서나 문법이 헷갈리면 `document.describe`로 `editor-blocknote`의 최신 블록·속성 계약을 확인한다.
- 내용 파악·요약은 `document.read`로 원문 그대로 읽고, 수정할 `nodeId`나 표·컨테이너(`callout`, `toggle`, `columns`, `tabs`)·중첩 목록·각주 구조 확인은 `document.inspectBlocks`로 필요한 블록만 필터링해 조회한다.
- YAML Frontmatter 속성은 `setProperty`로, 각주 추가는 `addFootnote`로, 표(파이프 표 ↔ 병합·색상 HTML 표) 구조 수정은 `editTable`로 `document.applyBlocks`에 제출한다.
- 원문을 건드리지 않는 근거·검증 표시는 `document.mark`를, 시각 확인은 `document.capture`를 사용한다.
