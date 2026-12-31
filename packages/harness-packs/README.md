# `harness-packs`

에이전트 하네스의 **영역별 선언 데이터 팩(`.json` · `.md` · `SKILL.md`)**만 둡니다. 실행 로직은 `packages/agent-runtime/src/harness/`에 있습니다.

참조 형식: `"<pack>:<relative/path>"` (예: `core:rules/workspace-head.md`, `authoring:proposal.json`)

| 팩 | 역할 | 주요 파일 |
|---|---|---|
| `core` | 공통 규칙 · 샌드박스 · 어휘집 · 설정 | `pack.json`(compose) · `rules/*.md` · `sandbox/{policy.json,rules.md}` · `lexicon/ko.json` · `output-formats.json` · `messages.json` · `settings.json` |
| `authoring` | 변경안 검증 게이트 · 인라인 빠른 지시 | `pack.json` · `proposal.json` · `inline-actions.json` · `messages.json` |
| `blocknote-markdown` | BlockNote 기반 Markdown(`.md`) 도구 정본 · 규칙 · 스킬 (`scripts/check-agent-tools.mjs`로 앱 등록과 정합성 검증) | `pack.json` · `tools.json` · `tools.aliases.json` · `rules/markdown.md` · `skills/{markdown_editor,pinpoint_reading}/SKILL.md` |
| `outline` | 순수 Outline(`.outline`) 도구 · 규칙 · 스킬 | `pack.json` · `tools.json` · `rules/outline.md` · `skills/outline_architect/SKILL.md` |
| `resource` | 로컬 리소스 · 지식 덱(`.kdeck`) 도구 · 출처 규칙 | `pack.json` · `tools.json` · `messages.json` · `rules/resource.md` · `skills/knowledge_deck/SKILL.md` |
| `webPage` | 앱 내 웹 탭(`webViewer`) · 웹 페이지 조회 · 캡처 · HTML · PDF · 인터랙션 도구 정본 · 규칙 · 스킬 | `pack.json` · `tools.json` · `rules/webPage.md` · `skills/{web_page_analysis,web_ux_inspector,web_page_capture}/SKILL.md` |
| `workspace` | 작업 폴더(Vault) 구조 · 파일/폴더 이동·정리 · 캡처 이미지/첨부 관리 도구 정본 · 규칙 · 스킬 | `pack.json` · `tools.json` · `rules/workspace.md` · `skills/asset_organizer/SKILL.md` |
| `desktop` | 데스크톱 앱 에이전트 조립 레시피 · 실행 규칙 | `pack.json`(compose) · `rules/*.md` |

- Node 런타임: `harness-packs/node` (`createDiskPackReader`가 파일 `mtimeMs`를 확인해 재시작 없이 즉시 반영)
- 브라우저 · Playground: `harness-packs` (`import.meta.glob(..., { query: '?raw' })`로 디스크 원본 파일을 그대로 수집)
