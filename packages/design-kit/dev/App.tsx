import { useMemo, useState, useSyncExternalStore } from 'react';
import { Badge } from '../src/core/display/badge';
import { Button } from '../src/core/inputs/button';
import { Input } from '../src/core/inputs/input';
import { Toast } from '../src/core/overlays/toast';
import { Tooltip } from '../src/core/overlays/tooltip';
import { setDensity, setTheme, type DensityMode, type ThemeMode } from '../src/tokens';
import { GROUPS } from './groups';
import type { StoryMeta } from './story';

const storyModules = import.meta.glob<StoryMeta>('./stories/**/*.story.tsx', {
  eager: true,
  import: 'default',
});

interface StoryEntry {
  slug: string;
  href: string;
  story: StoryMeta;
}

const entries: StoryEntry[] = Object.entries(storyModules)
  .map(([path, story]) => {
    const slug = path.replace('./stories/', '').replace(/\.story\.tsx$/, '');
    return { slug, href: `#/${slug}`, story };
  })
  .sort((a, b) => a.story.order - b.story.order || a.story.title.localeCompare(b.story.title));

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

  const logAction = (msg: string) => {
    const stamp = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    setLogs((prev) => [`[${stamp}] ${msg}`, ...prev].slice(0, 40));
  };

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

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GROUPS.map((group) => ({
      group,
      items: entries.filter(
        (e) =>
          e.story.group === group.id &&
          (!q ||
            e.story.title.toLowerCase().includes(q) ||
            e.story.basePart.toLowerCase().includes(q) ||
            e.slug.toLowerCase().includes(q)),
      ),
    })).filter((s) => s.items.length > 0);
  }, [query]);

  const active = entries.find((e) => e.slug === hash) ?? entries[0];

  return (
    <Toast.Provider>
      <Tooltip.Provider delay={250}>
        <div className="dk-book" data-dd-kit>
          <aside className="dk-sidebar">
            <div className="dk-brand">
              <span>DDStudio Design Kit</span>
              <Badge variant="accent">{entries.length}</Badge>
            </div>
            <Input
              size="sm"
              placeholder="컴포넌트 검색..."
              value={query}
              onValueChange={setQuery}
            />
            <nav aria-label="컴포넌트 목록">
              {filteredSections.map(({ group, items }) => (
                <div key={group.id}>
                  <div className="dk-nav-group-title">{group.title}</div>
                  {items.map((item) => (
                    <a
                      key={item.slug}
                      href={item.href}
                      className="dk-nav-item"
                      data-active={item.slug === active?.slug}
                    >
                      <span>{item.story.title}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        {item.story.extensionsSpec && item.story.extensionsSpec.length > 0 && (
                          <Badge variant="info">확장</Badge>
                        )}
                        <Badge variant={item.story.tier === 'Tier 1' ? 'accent' : 'outline'}>
                          {item.story.tier.replace('Tier ', 'T')}
                        </Badge>
                      </span>
                    </a>
                  ))}
                </div>
              ))}
            </nav>
          </aside>

          <main className="dk-main">
            <header className="dk-topbar">
              <div className="dk-meta-row">
                <strong>{active?.story.title}</strong>
                {active && <Badge variant="accent">{active.story.tier}</Badge>}
              </div>
              <div className="dk-topbar-controls">
                <Button size="sm" variant="outline" onClick={toggleDensity}>
                  밀도: {density === 'default' ? '기본' : '컴팩트'}
                </Button>
                <Button size="sm" variant="outline" onClick={toggleTheme}>
                  테마: {theme === 'light' ? '라이트' : '다크'}
                </Button>
              </div>
            </header>

            {active && (
              <div className="dk-canvas">
                <div>
                  <p style={{ margin: '0 0 8px', color: 'var(--dd-text-secondary)' }}>
                    {active.story.description}
                  </p>
                  <div className="dk-meta-row">
                    <span className="dk-code-pill">바탕: {active.story.basePart}</span>
                    <span className="dk-code-pill">{active.story.exportPath}</span>
                    {active.story.docsUrl && (
                      <a
                        className="dk-code-pill"
                        href={active.story.docsUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: 'var(--dd-accent)', textDecoration: 'none' }}
                      >
                        공식 문서 ↗
                      </a>
                    )}
                  </div>
                </div>

                <section className="dk-stage" aria-label="컴포넌트 미리보기">
                  {active.story.render(logAction)}
                </section>

                {active.story.propsSpec && active.story.propsSpec.length > 0 && (
                  <section>
                    <h3 style={{ margin: '0 0 8px', fontSize: 'var(--dd-ui-size)' }}>Props 명세</h3>
                    <table className="dk-spec-table">
                      <thead>
                        <tr>
                          <th>이름</th>
                          <th>타입</th>
                          <th>기본값</th>
                          <th>설명</th>
                        </tr>
                      </thead>
                      <tbody>
                        {active.story.propsSpec.map((row) => (
                          <tr key={row.name}>
                            <td><code>{row.name}</code></td>
                            <td><code>{row.type}</code></td>
                            <td><code>{row.defaultValue ?? '-'}</code></td>
                            <td>{row.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                )}

                {active.story.extensionsSpec && active.story.extensionsSpec.length > 0 && (
                  <section aria-label="확장 및 추가 구현 가능 기능">
                    <h3 style={{ margin: '0 0 8px', fontSize: 'var(--dd-ui-size)' }}>확장 · 추가 구현 가능 기능</h3>
                    <table className="dk-spec-table">
                      <thead>
                        <tr>
                          <th>기능</th>
                          <th>상태</th>
                          <th>제공 모듈 · 패턴</th>
                          <th>설명</th>
                        </tr>
                      </thead>
                      <tbody>
                        {active.story.extensionsSpec.map((row) => (
                          <tr key={row.feature}>
                            <td><strong>{row.feature}</strong></td>
                            <td>
                              <Badge
                                variant={
                                  row.status === '기본 포함'
                                    ? 'success'
                                    : row.status === '확장 가능'
                                      ? 'info'
                                      : 'outline'
                                }
                              >
                                {row.status}
                              </Badge>
                            </td>
                            <td><code>{row.provider}</code></td>
                            <td>{row.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                )}

                {active.story.tuningNotes && active.story.tuningNotes.length > 0 && (
                  <section>
                    <h3 style={{ margin: '0 0 8px', fontSize: 'var(--dd-ui-size)' }}>튜닝 포인트</h3>
                    <ul style={{ margin: 0, paddingLeft: '18px', color: 'var(--dd-text-secondary)' }}>
                      {active.story.tuningNotes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="dk-actions-log">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 'var(--dd-ui-size-sm)' }}>Actions 로그</strong>
                    <Button size="xs" variant="ghost" onClick={() => setLogs([])}>지우기</Button>
                  </div>
                  <pre>{logs.length > 0 ? logs.join('\n') : '아직 기록된 상호작용이 없습니다.'}</pre>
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
      </Tooltip.Provider>
    </Toast.Provider>
  );
}
