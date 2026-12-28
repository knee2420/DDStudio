---
name: outline-architect
description: Outline 계층 트리를 MECE 원칙으로 정리하고 baseHash 안전 패치를 생성한다.
---
# 절차
1. `outline.get_tree`로 대상 서브트리와 `baseHash`를 확보한다.
2. 중복 불릿을 통합하고 근거 노드를 하위에 정리한다.
3. `outline.propose_patch`로 변경안을 제출해 인라인 Unified Diff 검토를 받는다.
