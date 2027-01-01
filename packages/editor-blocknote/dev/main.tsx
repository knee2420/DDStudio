import 'design-kit/tokens/tokens.css';
import { StrictMode, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import type { CompareWords, DocumentEditor } from '../src/index';
import { contribViewExtensions, DocumentDiffView, DocumentOutline, EditorView, FindReplacePanel, MarkerNotes, PropertiesView, WordCount } from '../src/react';
import type { Demo } from './demo';
import { GROUPS } from './groups';
import { Inspector } from './Inspector';
import { Playground } from './Playground';
import { sampleServices } from './sampleServices';
import { SpecTables } from './SpecTables';
import './styles.css';

/** 앱이 하는 일(문서 찾기, 파일 저장 등)은 메모리에서 흉내 낸다 */
const allExtensions = contribViewExtensions(sampleServices());

// 페이지 자동 수집. 폴더를 추가하면 목록에 바로 나온다. 위치 규약은 demo.ts에 있다.
const modules = import.meta.glob<Demo>(
  ['../test/exports/*/demo.ts', '../test/features/*/demo.ts', '../src/contrib/*/test/*/demo.ts'],
  { eager: true, import: 'default' },
);

/** 기능(contrib)마다 화면 폴더의 CSS. 블록의 기본 모양은 BlockNote가 그리고, 우리는 색과 글꼴만 잇는다 (theme.css) */
const styles = Object.keys(import.meta.glob('../src/contrib/*/browser/*.css', { query: '?raw' })).map((path) => path.replace('../', ''));
const BASIC_STYLES = ['src/browser/theme.css'];

interface Page {
  /** 폴더 이름 */
  slug: string;
  /** 주소 (#/<묶음>/<페이지>) */
  href: string;
  /** contrib에서 온 페이지인지 */
  contrib: boolean;
  demo: Demo;
  /** 이 기능의 CSS 파일. 라이브 데모의 CSS 칸에 나온다 */
  css: string[];
}

const pages: Page[] = Object.entries(modules).map(([path, demo]) => {
  const slug = path.match(/([^/]+)\/demo\.ts$/)![1];
  const contrib = path.match(/contrib\/([^/]+)\//)?.[1];
  const own = styles.filter((file) => file.startsWith(`src/contrib/${contrib}/`));
  return { slug, href: `#/${demo.group}/${slug}`, contrib: contrib !== undefined, demo, css: own.length > 0 ? own : BASIC_STYLES };
});

// 묶음 순서대로, 묶음 안에서는 order, 같으면 제목 순. 페이지가 없는 묶음은 뺀다.
const sections = GROUPS.map((group) => ({
  group,
  pages: pages
    .filter((page) => page.demo.group === group.id)
    .sort((a, b) => a.demo.order - b.demo.order || a.demo.title.localeCompare(b.demo.title)),
})).filter((section) => section.pages.length > 0);

const ordered = sections.flatMap((section) => section.pages);

/** 주소의 # 뒤 경로. 새로고침해도 보던 페이지가 유지된다 */
function useHashPath(): string {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('hashchange', onChange);
      return () => window.removeEventListener('hashchange', onChange);
    },
    () => window.location.hash.replace(/^#\/?/, ''),
  );
}

/** 라이브 데모 상자: 위는 편집기, 아래는 인스펙터 */
function LiveDemo({ demo, css }: Pick<Page, 'demo' | 'css'>) {
  const extensions = demo.extensions ?? allExtensions;
  const [markdown, setMarkdown] = useState(demo.markdown);
  const [editor, setEditor] = useState<DocumentEditor | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  // 개발용 이중 실행(StrictMode)은 같은 편집기를 두 번 알린다. 데모 준비는 한 번만 한다
  const opened = useRef<DocumentEditor | null>(null);
  const open = (ready: DocumentEditor) => {
    if (opened.current === ready) return;
    opened.current = ready;
    setEditor(ready);
    demo.onReady?.(ready);
  };
  // 앱이 편집기 둘레에 놓는 화면. 바탕만 켠 페이지에는 놓지 않는다
  const around = demo.extensions ? null : editor;
  return (
    <section className="demo">
      <div className="demo-header">
        라이브 데모
        {around && (
          <label>
            <input
              type="checkbox"
              checked={suggesting}
              onChange={(event) => {
                setSuggesting(event.target.checked);
                around.commands.setSuggesting(event.target.checked);
              }}
            />
            제안 모드
          </label>
        )}
      </div>
      <div className="demo-editor">
        {around && <FindReplacePanel editor={around} />}
        {around && <PropertiesView editor={around} />}
        <div className="demo-body">
          <EditorView markdown={demo.markdown} extensions={extensions} onChange={setMarkdown} onReady={open} />
          {around && <MarkerNotes editor={around} />}
          {around && <DocumentOutline editor={around} />}
        </div>
        {around && <WordCount editor={around} />}
      </div>
      <Inspector markdown={markdown} extensions={extensions} css={css} />
    </section>
  );
}

/** 빈칸으로 나눈 낱말의 앞뒤에서 같은 것을 뺀다. 앱은 비교 엔진의 것을 넘긴다 */
const compareWords: CompareWords = (before, after) => {
  const [a, b] = [before.split(/(?<=\s)/), after.split(/(?<=\s)/)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  return [
    { kind: 'same' as const, text: a.slice(0, start).join('') },
    { kind: 'removed' as const, text: a.slice(start, a.length - end).join('') },
    { kind: 'added' as const, text: b.slice(start, b.length - end).join('') },
    { kind: 'same' as const, text: a.slice(a.length - end).join('') },
  ].filter(({ text }) => text !== '');
};

/** 견준 화면의 데모. 변경 옆의 단추를 누르면 그 변경을 고른다 */
function CompareDemo({ compare }: { compare: NonNullable<Demo['compare']> }) {
  const [layout, setLayout] = useState<'split' | 'unified'>('split');
  const [current, setCurrent] = useState<string | null>(null);
  return (
    <section className="demo">
      <div className="demo-header">
        라이브 데모
        <label>
          <input type="checkbox" checked={layout === 'unified'} onChange={(event) => setLayout(event.target.checked ? 'unified' : 'split')} />
          통합으로 보기
        </label>
      </div>
      <DocumentDiffView panes={compare[layout]} extensions={allExtensions} compareWords={compareWords} current={current} action={(change) => <button type="button" title={change} onClick={() => setCurrent(change)}>↩</button>} />
    </section>
  );
}

/** 페이지 하나: 제목, 설명, 라이브 데모, 위키 본문, 이전·다음 */
function DemoPage({ page }: { page: Page }) {
  const index = ordered.indexOf(page);
  const prev = ordered[index - 1];
  const next = ordered[index + 1];
  return (
    <article key={page.href}>
      <h1>
        {page.demo.title}
        {page.contrib && <span className="badge">contrib</span>}
      </h1>
      <p className="docs-lead">{page.demo.description}</p>
      {page.demo.compare ? <CompareDemo compare={page.demo.compare} /> : <LiveDemo demo={page.demo} css={page.css} />}
      {page.demo.spec && <SpecTables spec={page.demo.spec} />}
      <div className="docs-body">
        <EditorView markdown={page.demo.doc} editable={false} />
      </div>
      <footer className="docs-pager">
        {prev ? <a href={prev.href}>← {prev.demo.title}</a> : <span />}
        {next ? <a href={next.href}>{next.demo.title} →</a> : <span />}
      </footer>
    </article>
  );
}

/** 묶음 소개 페이지: 묶음 설명과 그 안의 페이지 카드 */
function GroupPage({ section }: { section: (typeof sections)[number] }) {
  return (
    <article>
      <h1>{section.group.title}</h1>
      <p className="docs-lead">{section.group.description}</p>
      <div className="cards">
        {section.pages.map((page) => (
          <a key={page.href} className="card" href={page.href}>
            <strong>
              {page.demo.title}
              {page.contrib && <span className="badge">contrib</span>}
            </strong>
            <span>{page.demo.description}</span>
          </a>
        ))}
      </div>
    </article>
  );
}

/** 처음 열면 나오는 페이지 */
const PLAYGROUND = 'playground';

function DocsSite() {
  const path = useHashPath();
  const playground = path === '' || path === PLAYGROUND;
  const [groupId, slug] = path.split('/');
  const section = sections.find((item) => item.group.id === groupId);
  const page = slug ? section?.pages.find((item) => item.slug === slug) : undefined;
  // 주소가 맞지 않으면 첫 페이지
  const current = page ?? (section && !slug ? undefined : ordered[0]);
  const currentSection = current ? sections.find((item) => item.pages.includes(current))! : section!;

  return (
    <div className="docs">
      <aside className="docs-sidebar">
        <a className="docs-brand" href="#/">
          editor-blocknote <span>docs</span>
        </a>
        <a className={playground ? 'active' : undefined} href={`#/${PLAYGROUND}`}>
          에디터 체험
        </a>
        {sections.map((item) => (
          <section key={item.group.id}>
            <a
              className={!playground && !current && item === currentSection ? 'group active' : 'group'}
              href={`#/${item.group.id}`}
            >
              {item.group.title}
            </a>
            {item.pages.map((entry) => (
              <a key={entry.href} href={entry.href} className={!playground && entry === current ? 'active' : undefined}>
                {entry.demo.title}
              </a>
            ))}
          </section>
        ))}
      </aside>

      {playground ? (
        <Playground />
      ) : (
        <main className="docs-main">
          <nav className="docs-breadcrumb">
            <a href="#/">editor-blocknote</a>
            <span>/</span>
            <a href={`#/${currentSection.group.id}`}>{currentSection.group.title}</a>
            {current && (
              <>
                <span>/</span>
                <span>{current.demo.title}</span>
              </>
            )}
          </nav>
          {current ? <DemoPage key={current.href} page={current} /> : <GroupPage section={currentSection} />}
        </main>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DocsSite />
  </StrictMode>,
);
