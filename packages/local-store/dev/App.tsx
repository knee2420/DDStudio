import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Toast } from 'design-kit/core/overlays/toast';
import { setDensity, setTheme, type DensityMode, type ThemeMode } from 'design-kit/tokens';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { GROUPS } from './groups';
import type { StorePageMeta } from './page';

const pageModules = import.meta.glob<StorePageMeta>('./pages/*.page.tsx', {
  eager: true,
  import: 'default',
});

const GROUP_ORDER = new Map<string, number>(GROUPS.map((g, i) => [g.id, i]));

interface PageEntry {
  slug: string;
  href: string;
  page: StorePageMeta;
}

const entries: PageEntry[] = Object.entries(pageModules)
  .map(([path, page]) => {
    const slug = path.replace('./pages/', '').replace(/\.page\.tsx$/, '');
    return { slug, href: `#/${slug}`, page };
  })
  .sort(
    (a, b) =>
      (GROUP_ORDER.get(a.page.group) ?? 99) - (GROUP_ORDER.get(b.page.group) ?? 99) ||
      a.page.order - b.page.order ||
      a.page.title.localeCompare(b.page.title),
  );

function useHashPath(): string {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('hashchange', onChange);
      return () => window.removeEventListener('hashchange', onChange);
    },
    () => window.location.hash.replace(/^#\/?/, ''),
  );
}

export function App() {
  const hash = useHashPath();
  const [query, setQuery] = useState('');
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [density, setDensityState] = useState<DensityMode>('default');
  const [logs, setLogs] = useState<string[]>([]);

  const logAction = useCallback((msg: string) => {
    const stamp = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    setLogs((prev) => [`[${stamp}] ${msg}`, ...prev].slice(0, 40));
  }, []);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setThemeState(next);
    setTheme(next);
  };

  const toggleDensity = () => {
    const next: DensityMode = density === 'default' ? 'compact' : 'default';
    setDensityState(next);
    setDensity(next);
  };

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GROUPS.map((group) => ({
      group,
      items: entries.filter(
        (e) =>
          e.page.group === group.id &&
          (!q || e.page.title.toLowerCase().includes(q) || e.slug.toLowerCase().includes(q)),
      ),
    })).filter((s) => s.items.length > 0);
  }, [query]);

  const active = entries.find((e) => e.slug === hash) ?? entries[0];

  return (
    <Toast.Provider>
      <div className="ls-book" data-dd-kit>
        <aside className="ls-sidebar">
          <div className="ls-brand">
            <span>local-store</span>
            <Badge variant="accent">{entries.length}</Badge>
          </div>
          <Input size="sm" placeholder="페이지 검색..." value={query} onValueChange={setQuery} />
          <nav aria-label="로컬 스토어 페이지 목록">
            {sections.map(({ group, items }) => (
              <div key={group.id}>
                <div className="ls-nav-group-title">{group.title}</div>
                {items.map((item) => (
                  <a
                    key={item.slug}
                    href={item.href}
                    className="ls-nav-item"
                    data-active={item.slug === active?.slug}
                  >
                    <span>{item.page.title}</span>
                    <Badge variant={item.page.badge === 'live' ? 'accent' : 'outline'}>
                      {item.page.badge}
                    </Badge>
                  </a>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <main className="ls-main">
          <header className="ls-topbar">
            <div className="ls-row">
              <strong>{active?.page.title}</strong>
              {active && <Badge variant="accent">{active.page.badge}</Badge>}
            </div>
            <div className="ls-row">
              <Button size="sm" variant="outline" onClick={toggleDensity}>
                밀도: {density === 'default' ? '기본' : '컴팩트'}
              </Button>
              <Button size="sm" variant="outline" onClick={toggleTheme}>
                테마: {theme === 'light' ? '라이트' : '다크'}
              </Button>
            </div>
          </header>

          {active && (
            <div className="ls-canvas">
              <div>
                <p style={{ margin: '0 0 8px', color: 'var(--dd-text-secondary)' }}>
                  {active.page.description}
                </p>
                <span className="ls-code-pill">{active.page.exportPath}</span>
              </div>

              <section className="ls-stage" aria-label="실행 영역">
                {active.page.render(logAction)}
              </section>

              {active.page.spec && active.page.spec.length > 0 && (
                <section>
                  <h3 style={{ margin: '0 0 8px', fontSize: 'var(--dd-ui-size)' }}>계약 명세</h3>
                  <table className="ls-spec-table">
                    <thead>
                      <tr>
                        <th>메서드</th>
                        <th>시그니처</th>
                        <th>설명</th>
                      </tr>
                    </thead>
                    <tbody>
                      {active.page.spec.map((row) => (
                        <tr key={row.name}>
                          <td><code>{row.name}</code></td>
                          <td><code>{row.type}</code></td>
                          <td>{row.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              <section>
                <div className="ls-row" style={{ justifyContent: 'space-between', marginBottom: '6px' }}>
                  <strong style={{ fontSize: 'var(--dd-ui-size-sm)' }}>Actions 로그</strong>
                  <Button size="xs" variant="ghost" onClick={() => setLogs([])}>지우기</Button>
                </div>
                <pre className="ls-pre">{logs.length > 0 ? logs.join('\n') : '아직 기록된 동작이 없습니다.'}</pre>
              </section>
            </div>
          )}
        </main>
      </div>

      <Toast.Portal>
        <Toast.Viewport>
          <Toast.List />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
