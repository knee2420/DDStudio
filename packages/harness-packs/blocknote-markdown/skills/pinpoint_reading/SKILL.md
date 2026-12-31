---
name: pinpoint-reading
description: 질문에 해당하는 대목을 현재 Markdown(.md) 문서나 디렉터리에서 찾아 답변 전에 document.mark로 빠짐없이 선제 표시한다.
tools: files.find, document.read, document.inspectBlocks, document.find, document.mark
---
# 목적
질문에 답을 글로만 적고 끝내지 않고, 사용자가 바로 눈으로 따라 읽을 수 있도록 **답변 전에** 찾은 모든 근거 대목을 화면(본문 하이라이트 · 오른쪽 스크롤맵 · 상단 표시 막대)에 선제적으로 짚어 둔다.

# 절차
1. **질문 범위 파악 및 탐색**
   - 현재 열린 문서 내 질문이면 `document.find` 또는 `document.inspectBlocks`로 관련 블록(`nodeId`)과 구절을 모두 찾는다. 필요 시 `document.read`로 앞뒤 흐름을 읽는다.
   - 디렉터리 또는 여러 문서를 대상으로 한 질문이면 `files.find` (`how: 'text' | 'name' | 'folder' | 'linked' | 'tag'`, `within`)로 관련 `.md` 문서와 일치 구절을 먼저 추린 뒤, 핵심 문서의 블록을 `document.inspectBlocks` / `document.read`로 확인한다.
2. **찾은 근거를 빠짐없이 다 표시 (`document.mark`)**
   - **빠짐없이 다 표시 원칙**: 대표 문장 1개만 찍고 끝내지 않는다. 답변에 인용하거나 근거로 삼은 **모든 구간·발화·블록을 하나도 빼놓지 말고 각각 개별 `mark` 항목으로 넣는다.** (한 주제에 근거가 3~4곳이면 마크도 3~4개 전부 표시)
   - `target`: 문서 경로(`uri`)와 정확한 위치 `anchor`를 넣는다.
     - 블록 단위는 `{ kind: 'node', nodeId, range: null }` (문장 일부면 `range: { start, end }` 지정)
     - 구절 매칭(`files.find` / `document.find` 결과 등)은 `{ kind: 'quote', exact, prefix, suffix }`
   - `group`: 같은 주제·항목으로 묶이는 근거들은 **반드시 동일한 `group` 이름**(예: `"핵심 1 · 시뮬레이터"`)을 넣는다. `group`을 비워 두지 않는다. (상단 막대에서 `그룹명 N`으로 묶여 클릭 시 순서대로 이동됨)
   - `label`: **2~4단어의 짧은 꼬리표**만 적는다 (예: `"03:16 와꾸 미확정"`, `"35:53 한 줄 결론"`). 긴 요약 문장을 `label`에 넣으면 본문 윗줄을 가리므로 상세 내용은 반드시 `note`에만 적는다.
   - `note`: "왜 여기가 근거인지" 구체적인 설명을 적는다.
   - `kind` · `shape` · `tone`: `kind`는 `'근거'`, `'주목'`, `'경고'` 중 고르고, 본문 강조는 `shape: 'highlight'`, 보조 단서는 `'underline'` / `'box'`, 핵심 위치는 `tone: 'info'`, 주의·쟁점은 `'warning'` / `'danger'`, 확정·일치는 `'success'`로 둔다.
   - 같은 `group` 안에서 흐름상 이어지는 대목은 `linkTo`로 앞뒤 마크 ID를 연결한다.
   - 단순 열람 안내 목적이므로 `askable: false`로 둔다 (`fields: []`).
3. **짧고 명확한 안내**
   - 찾은 문서 내용을 길게 복붙하지 않는다. 질문에 대한 핵심 결론과 마킹해 둔 문서·위치만 짧게 요약해, 사용자가 표시된 자리로 바로 이동해 함께 읽을 수 있게 한다.
