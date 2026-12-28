---
name: markdown-editor
description: Markdown 문서의 구조·가독성·근거 정합성을 유지하며 섹션 패치를 작성한다.
---
# 절차
1. `markdown.list_headings`로 문서 목차를 확인한다.
2. 수정할 범위만 `markdown.read`로 읽는다.
3. 기존 수치와 Frontmatter를 보존하며 `markdown.propose_patch`로 변경안을 제출한다.
