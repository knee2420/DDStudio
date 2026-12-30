---
name: blocknote-markdown
description: BlockNote 단일 엔진 기반 Markdown(.md) 문서의 구조·가독성·근거 정합성을 유지하며 블록 단위 편집을 수행한다.
---
# 절차
1. 처음 고치기 전에 `document.describe`로 `editor-blocknote`가 지원하는 블록·속성 계약을 확인한다.
2. 내용 파악·요약은 `document.read`로 원문 그대로 가볍게 읽는다 (`snapshotId` 확보).
3. 수정할 블록의 `nodeId`가 필요하거나 표·컨테이너(`callout`, `toggle`, `columns`, `tabs`)·각주·중첩 목록 구조가 헷갈릴 때는 `document.inspectBlocks`로 `types`·`parentId`·`query`·`target`·`includeText: false` 필터를 사용해 필요한 블록만 정밀 조회한다.
   - 컨테이너와 중첩 목록 안의 자식 블록은 `parentId`를 가지며 개별 `nodeId`로 수정할 수 있다.
   - 파이프 표와 병합·배경색 HTML `<table>`은 모두 단일 `table` 블록으로 읽힌다.
4. 본문 일괄 검색·조사 맞춤·미지원 표기 검사가 필요하면 `document.find`를 사용한다.
5. `document.applyBlocks`로 변경을 제출한다.
   - 각주 추가는 `addFootnote`를 사용해 번호 발번과 4칸 들여쓰기를 편집기 엔진에 맡긴다.
   - 표 수정(셀 값·행/열 추가·삭제·셀 병합/분할·정렬·배경색·헤더)은 `editTable`의 `changes` 배열을 사용해 파이프 표 ↔ HTML `<table>` 전환을 편집기 엔진에 맡긴다.
   - 문서 속성(Frontmatter) 추가·수정·삭제(`value: null`)는 `setProperty`를 사용한다.
6. 근거·검증 표시는 `document.mark`, 렌더링 결과 확인은 `document.capture`로 마무리한다.
