import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import type { EditorServices, MarkdownSyntax, SyntaxAttribute, SyntaxCapability, SyntaxCapabilityMenu, SyntaxCapabilityStatus } from 'editor-blocknote';
import { useState } from 'react';
import MarkdownPreview from '../../../../editor/browser/editors/markdownPreview';
import { renderDiagram, renderMath } from '../../../../editor/browser/notations';

/** 문서와 똑같이 그린다. 예시에 적힌 파일과 문서는 없어서 비어 보인다 */
const SERVICES: EditorServices = { renderMath, renderDiagram };

type FilterKey = 'all' | 'needs-cleanup' | MarkdownSyntax['kind'];

const KINDS: readonly { kind: MarkdownSyntax['kind']; title: string; detail: string }[] = [
  { kind: 'block', title: '블록', detail: '한 줄·한 영역을 차지하는 블록 문법 (텍스트 블록부터 순서대로)' },
  { kind: 'inline', title: '문장 안', detail: '글 사이에 끼워 넣는 인라인 표기' },
  { kind: 'style', title: '서식', detail: '글자에 입히는 스타일 표기' },
  { kind: 'text', title: '글자로 된 약속', detail: '원문을 글자 그대로 두고 화면에서만 해석·꾸미는 표기' },
];

const CAPABILITY_BADGE: Readonly<Record<SyntaxCapabilityStatus, { label: string; variant: 'success' | 'warning' | 'danger' | 'neutral' }>> = {
  saved: { label: '저장됨', variant: 'success' },
  conditional: { label: '조건부 저장', variant: 'warning' },
  'unsaved-ui': { label: '미저장 UI', variant: 'danger' },
  'hidden-prop': { label: 'UI 꺼짐', variant: 'neutral' },
};

const hasUnsavedUi = (syntax: MarkdownSyntax): boolean =>
  (syntax.unsaved?.length ?? 0) > 0 || (syntax.capabilities?.some((cap) => cap.status === 'unsaved-ui') ?? false);

const matches = (
  { name, title, summary = '', example, alternates = [], attributes = {}, unsaved = [], hiddenProps = [], capabilities = [] }: MarkdownSyntax,
  query: string,
) =>
  [
    name,
    title,
    summary,
    example,
    ...alternates,
    ...Object.keys(attributes),
    ...unsaved,
    ...hiddenProps,
    ...capabilities.flatMap((c) => [c.label, c.prop ?? '', c.markdown ?? '', c.note ?? '']),
  ].some((text) => text.toLowerCase().includes(query));

/** 편집기가 갖고 있는 저장 표기의 약속을 그대로 보인다. 여기에 따로 적은 문법은 없다 */
export function SyntaxPage({ all }: { all: readonly MarkdownSyntax[] }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');

  const cleanupCount = all.filter(hasUnsavedUi).length;
  const trimmed = query.trim().toLowerCase();
  const shown = all.filter((syntax) => {
    if (filter === 'needs-cleanup' && !hasUnsavedUi(syntax)) return false;
    if (filter !== 'all' && filter !== 'needs-cleanup' && syntax.kind !== filter) return false;
    return !trimmed || matches(syntax, trimmed);
  });

  const filters: readonly { key: FilterKey; label: string; count: number }[] = [
    { key: 'all', label: '전체', count: all.length },
    { key: 'needs-cleanup', label: '정리 필요', count: cleanupCount },
    ...KINDS.map(({ kind, title }) => ({ key: kind as FilterKey, label: title, count: all.filter((s) => s.kind === kind).length })),
  ];

  return (
    <section className="app-syntax-page" aria-label="문법 계약">
      <header className="app-syntax-header">
        <div className="app-syntax-title-row">
          <h2>문법 계약</h2>
          <Badge variant="outline">개발자 전용</Badge>
        </div>
        <p className="app-syntax-desc">
          편집기 코드에 등록된 저장 표기 {all.length}가지입니다. 실제 동작과 다르면 자동 테스트(<code>markdownSyntax.test.ts</code>)가 실패합니다.
        </p>

        <div className="app-syntax-legend" aria-label="상태 기준">
          <span><Badge variant="success">저장됨</Badge> <code>.md</code>에 그대로 저장·복원</span>
          <span><Badge variant="warning">조건부 저장</Badge> 허용된 부모 블록에서만 저장</span>
          <span><Badge variant="danger">미저장 UI</Badge> 버튼은 켜져 있지만 저장 시 초기화 (정리 대상)</span>
          <span><Badge variant="neutral">UI 꺼짐</Badge> 엔진 스키마에만 있고 화면에서 숨긴 속성</span>
        </div>

        <div className="app-syntax-controls">
          <div className="app-syntax-filters" role="group" aria-label="분류 필터">
            {filters.map(({ key, label, count }) => (
              <Button
                key={key}
                size="xs"
                variant={filter === key ? 'primary' : 'outline'}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label} <span className="app-syntax-filter-count">{count}</span>
              </Button>
            ))}
          </div>
          <Input size="sm" type="search" aria-label="문법 찾기" placeholder="이름, 표기, 속성으로 찾기" value={query} onValueChange={setQuery} />
        </div>
      </header>

      {KINDS.map(({ kind, title, detail }) => {
        const items = shown.filter((syntax) => syntax.kind === kind);
        return (
          items.length > 0 && (
            <section key={kind} className="app-syntax-group" aria-label={title}>
              <div className="app-syntax-group-head">
                <h3>{title}</h3>
                <small>{items.length}가지 · {detail}</small>
              </div>
              <ul className="app-syntax-list">
                {items.map((syntax) => (
                  <SyntaxItem key={syntax.name} syntax={syntax} />
                ))}
              </ul>
            </section>
          )
        );
      })}
      {shown.length === 0 && <p className="app-syntax-empty">찾는 문법이 없습니다</p>}
    </section>
  );
}

function SyntaxItem({ syntax }: { syntax: MarkdownSyntax }) {
  const { name, title, summary, example, attributes, alternates, capabilities, unsaved, hiddenProps } = syntax;
  const [isOpen, setIsOpen] = useState(false);
  const unsavedCount = unsaved?.length ?? 0;
  const hiddenCount = hiddenProps?.length ?? 0;

  return (
    <li className="app-syntax-card" aria-label={title} data-needs-cleanup={unsavedCount > 0 || undefined}>
      <div className="app-syntax-head">
        <div className="app-syntax-head-left">
          <b>{title}</b>
          <code className="app-syntax-id">{name}</code>
          {unsavedCount > 0 ? (
            <Badge variant="danger">미저장 UI {unsavedCount}</Badge>
          ) : hiddenCount > 0 ? (
            <Badge variant="neutral">UI 꺼짐 {hiddenCount}</Badge>
          ) : (
            <Badge variant="success">완전 저장</Badge>
          )}
        </div>
        <Button size="sm" variant="ghost" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? '모습 닫기' : '모습 보기'}
        </Button>
      </div>

      {summary && <p className="app-syntax-summary">{summary}</p>}

      <div className="app-syntax-code-block">
        <span className="app-syntax-code-label">저장 표기 (.md)</span>
        <pre>{example}</pre>
      </div>

      {isOpen && (
        <div className="app-syntax-preview" role="group" aria-label={`${title} 모습`}>
          <MarkdownPreview text={`${example}\n`} part={null} services={SERVICES} />
        </div>
      )}

      {capabilities && capabilities.length > 0 && <CapabilityTable items={capabilities} />}

      {(attributes || alternates || (unsaved && unsaved.length > 0) || (hiddenProps && hiddenProps.length > 0)) && (
        <dl className="app-syntax-meta">
          {attributes && (
            <>
              <dt>저장 속성</dt>
              <dd>
                {Object.entries(attributes).map(([key, attribute]) => (
                  <Attribute key={key} name={key} {...attribute} />
                ))}
              </dd>
            </>
          )}
          {alternates && (
            <>
              <dt>함께 읽는 표기</dt>
              <dd>
                {alternates.map((each) => (
                  <pre key={each}>{each}</pre>
                ))}
              </dd>
            </>
          )}
          {unsaved && unsaved.length > 0 && (
            <>
              <dt className="app-syntax-unsaved">미저장 UI</dt>
              <dd>
                <div className="app-syntax-prop-chips">
                  {unsaved.map((each) => (
                    <code key={each} className="app-syntax-chip-danger">{each}</code>
                  ))}
                </div>
                <span className="app-syntax-meta-note">화면에서 조작할 수 있지만 .md에 저장되지 않아 다시 열면 초기화됩니다.</span>
              </dd>
            </>
          )}
          {hiddenProps && hiddenProps.length > 0 && (
            <>
              <dt className="app-syntax-hidden-label">UI 꺼짐</dt>
              <dd>
                <div className="app-syntax-prop-chips">
                  {hiddenProps.map((each) => (
                    <code key={each} className="app-syntax-chip-muted">{each}</code>
                  ))}
                </div>
                <span className="app-syntax-meta-note">편집기 내부 스키마에만 남아 있고 화면 버튼은 이미 숨긴 속성입니다.</span>
              </dd>
            </>
          )}
        </dl>
      )}
    </li>
  );
}

const CAPABILITY_MENUS: readonly { menu: SyntaxCapabilityMenu; title: string; subtitle: string }[] = [
  { menu: 'selection', title: 'SelectionMenu', subtitle: '글자·블록 선택 시 뜨는 상단 툴바' },
  { menu: 'block', title: 'BlockMenu', subtitle: '블록 왼쪽 ⋮⋮ 손잡이 메뉴' },
];

function CapabilityTable({ items }: { items: readonly SyntaxCapability[] }) {
  return (
    <div className="app-syntax-cap-groups">
      {CAPABILITY_MENUS.map(({ menu, title, subtitle }) => {
        const rows = items.filter((item) => item.menu === menu);
        if (rows.length === 0) return null;
        return (
          <div key={menu} className="app-syntax-cap-wrap">
            <div className="app-syntax-cap-head">
              <code className="app-syntax-menu-tag">{title}</code>
              <span>{subtitle}</span>
            </div>
            <table className="app-syntax-cap-table">
              <thead>
                <tr>
                  <th>화면 버튼 · 메뉴</th>
                  <th>상태</th>
                  <th>저장 방식 · 비고</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const badge = CAPABILITY_BADGE[item.status];
                  return (
                    <tr key={`${menu}:${item.label}`} data-status={item.status}>
                      <td className="app-syntax-cap-name">
                        <span>{item.label}</span>
                        {item.prop && <code>{item.prop}</code>}
                      </td>
                      <td className="app-syntax-cap-status">
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </td>
                      <td className="app-syntax-cap-note">
                        {item.markdown && <code className="app-syntax-cap-md">{item.markdown}</code>}
                        {item.note && <span>{item.note}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

const Attribute = ({ name, required, values, note }: SyntaxAttribute & { name: string }) => (
  <p className="app-syntax-attr-row">
    <code>{name}</code>
    {required && <Badge variant="outline">필수</Badge>}
    {values && <span className="app-syntax-attr-values">{values.join(', ')}</span>}
    {note && <span className="app-syntax-attr-note">{note}</span>}
  </p>
);
