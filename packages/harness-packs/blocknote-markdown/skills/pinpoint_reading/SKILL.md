---
name: pinpoint-reading
description: 질문에 해당하는 대목을 현재 Markdown(.md) 문서나 디렉터리에서 찾아 답변 전에 document.mark로 선제 표시한다.
triggers: 어디, 어느, 찾아, 짚어, 표시, 마킹, 설명, 근거, 관련, pinpoint-reading
tools: files.find, document.read, document.inspectBlocks, document.find, document.mark
---
# 목적
질문에 답을 글로만 적고 끝내지 않고, 사용자가 바로 눈으로 따라 읽을 수 있도록 **답변 전에** 해당 문서와 대목을 화면(본문 하이라이트 · 오른쪽 스크롤맵 · 상단 표시 막대)에 선제적으로 짚어 둔다.

# 절차
1. **질문 범위 파악 및 탐색**
   - 현재 열린 문서 내 질문이면 `document.find` 또는 `document.inspectBlocks`로 관련 블록(`nodeId`)과 문맥을 특정한다. 필요 시 `document.read`로 앞뒤 흐름을 읽는다.
   - 디렉터리 또는 여러 문서를 대상으로 한 질문이면 `files.find` (`how: 'text' | 'name' | 'folder' | 'linked' | 'tag'`, `within`)로 관련 `.md` 문서와 일치 구절을 먼저 추린 뒤, 핵심 문서의 블록을 `document.inspectBlocks` / `document.read`로 확인한다.
2. **선제 마킹 (`document.mark`)**
   - 핵심 대목은 답변 작성 전에 한 번에 `document.mark`로 짚어 둔다. (문서를 수정하지 않는다.)
   - `target`: 문서 경로(`uri`)와 정확한 위치 `anchor`를 넣는다.
     - 블록 단위는 `{ kind: 'node', nodeId, range: null }` (문장 일부면 `range: { start, end }` 지정)
     - 구절 매칭(`files.find` / `document.find` 결과 등)은 `{ kind: 'quote', exact, prefix, suffix }`
   - `kind`: 질문 성격에 맞게 `'근거'`, `'주목'`, `'경고'` 등으로 구분한다.
   - `shape`: 본문 강조는 `'highlight'`, 보조 단서는 `'underline'` 또는 `'box'`.
   - `tone`: 핵심 답변 위치는 `'info'`, 주의·불일치·쟁점은 `'warning'` 또는 `'danger'`, 확인·일치 항목은 `'success'`.
   - `group` · `label` · `note`: `group`으로 주제별 묶음을 만들고, 짧은 이름표(`label`)와 "왜 여기가 핵심인지" 한 줄 설명(`note`)을 적는다. 서로 연결된 두 대목은 `linkTo`로 잇는다.
   - 단순 열람 안내 목적이므로 `askable: false`로 둔다 (`fields: []`).
3. **짧고 명확한 안내**
   - 찾은 문서 내용을 길게 복붙하지 않는다. 질문에 대한 핵심 결론과 마킹해 둔 문서·위치만 짧게 요약해, 사용자가 표시된 자리로 바로 이동해 함께 읽을 수 있게 한다.
