
## Outline (.outline) 작업 규칙
- 불릿 트리 수정 전 반드시 `outline.get_tree`로 현재 `baseHash`와 노드 ID를 확인한다.
- 사용자가 지정한 선택 불릿 또는 서브트리(`scope`) 밖의 노드는 건드리지 않는다.
