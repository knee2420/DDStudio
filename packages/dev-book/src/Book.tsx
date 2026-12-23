import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { setDensity, setTheme, type DensityMode, type ThemeMode } from 'design-kit/tokens';
import { useCallback, useState, useSyncExternalStore } from 'react';
import type { BookPage } from './page';

const subscribeHash = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};
const readHash = () => window.location.hash.replace(/^#\/?/, '');

/** `import.meta.glob('./pages/*.page.tsx', { eager: true, import: 'default' })` 결과로 스토리북 화면을 만든다. */
export function createBook(name: string, modules: Record<string, BookPage>) {
  const entries = Object.entries(modules)
    .map(([path, page]) => ({ slug: path.replace(/^.*\//, '').replace(/\.page\.tsx$/, ''), page }))
    .sort((a, b) => a.page.order - b.page.order || a.page.title.localeCompare(b.page.title));
  const groups = [...new Set(entries.map((e) => e.page.group))];

  return function Book() {
    const hash = useSyncExternalStore(subscribeHash, readHash);
    const [query, setQuery] = useState('');
    const [theme, setThemeState] = useState<ThemeMode>('light');
    const [density, setDensityState] = useState<DensityMode>('default');
    const [logs, setLogs] = useState<string[]>([]);
    const active = entries.find((e) => e.slug === hash) ?? entries[0];

    const logAction = useCallback((message: string) => {
      const stamp = new Date().toLocaleTimeString('ko-KR', { hour12: false });
      setLogs((prev) => [`[${stamp}] ${message}`, ...prev].slice(0, 40));
    }, []);

    const toggleTheme = () => {
      const next = theme === 'light' ? 'dark' : 'light';
      setThemeState(next);
      setTheme(next);
    };
    const toggleDensity = () => {
      const next = density === 'default' ? 'compact' : 'default';
      setDensityState(next);
      setDensity(next);
    };

    const q = query.trim().toLowerCase();
    const visible = entries.filter((e) => !q || `${e.page.title} ${e.slug}`.toLowerCase().includes(q));

    return (
      <div className="db-book" data-dd-kit>
        <aside className="db-sidebar">
          <div className="db-brand">
            <span>{name}</span>
            <Badge variant="accent">{entries.length}</Badge>
          </div>
          <Input size="sm" placeholder="페이지 검색..." value={query} onValueChange={setQuery} />
          <nav aria-label="페이지 목록">
            {groups.map((group) => {
              const items = visible.filter((e) => e.page.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group}>
                  <div className="db-nav-group-title">{group}</div>
                  {items.map((item) => (
                    <a key={item.slug} href={`#/${item.slug}`} className="db-nav-item" data-active={item === active}>
                      <span>{item.page.title}</span>
                      <Badge variant="outline">{item.page.badge}</Badge>
                    </a>
                  ))}
                </div>
              );
            })}
          </nav>
        </aside>

        <main className="db-main">
          <header className="db-topbar">
            <strong>{active?.page.title}</strong>
            <div className="db-row">
              <Button size="sm" variant="outline" onClick={toggleDensity}>
                밀도: {density === 'default' ? '기본' : '컴팩트'}
              </Button>
              <Button size="sm" variant="outline" onClick={toggleTheme}>
                테마: {theme === 'light' ? '라이트' : '다크'}
              </Button>
            </div>
          </header>

          {active && (
            <div className="db-canvas">
              <div>
                <p className="db-description">{active.page.description}</p>
                <span className="db-code-pill">{active.page.exportPath}</span>
              </div>

              <section key={active.slug} className="db-stage" aria-label="실행 영역">
                {active.page.render(logAction)}
              </section>

              {active.page.spec && (
                <table className="db-spec-table">
                  <thead>
                    <tr>
                      <th>이름</th>
                      <th>모양</th>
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
              )}

              <section>
                <div className="db-row db-row-between">
                  <strong>Actions 로그</strong>
                  <Button size="xs" variant="ghost" onClick={() => setLogs([])}>지우기</Button>
                </div>
                <pre className="db-pre">{logs.length > 0 ? logs.join('\n') : '아직 기록된 동작이 없습니다.'}</pre>
              </section>
            </div>
          )}
        </main>
      </div>
    );
  };
}
