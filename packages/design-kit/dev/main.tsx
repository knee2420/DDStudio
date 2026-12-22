import { StrictMode, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/tokens/base.css';
import '../src/tokens/document.css';
import '../src/presets/default.css';
import '../src/presets/editorial.css';
import '../src/presets/compact.css';
import '../src/prose/prose.css';
import './styles.css';
import { STORY_GROUPS, type KitPreset, type Story } from './story';

const modules = import.meta.glob<Story>('./stories/*.story.tsx', { eager: true, import: 'default' });
const allStories = Object.values(modules).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

const KITS: Array<{ id: KitPreset; label: string }> = [
  { id: 'default', label: 'Default (Clean)' },
  { id: 'editorial', label: 'Editorial (문서형)' },
  { id: 'compact', label: 'Compact (고밀도)' },
];

const ACCENTS = [
  { name: '킷 기본', value: '', color: '#6a00f5' },
  { name: '파랑', value: '#0969da', color: '#0969da' },
  { name: '초록', value: '#1a7f37', color: '#1a7f37' },
  { name: '주황', value: '#d97706', color: '#d97706' },
  { name: '로즈', value: '#e11d48', color: '#e11d48' },
] as const;

interface ActionEntry {
  id: number;
  time: string;
  action: string;
  detail?: string;
}

function useHashPath(): string {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('hashchange', onChange);
      return () => window.removeEventListener('hashchange', onChange);
    },
    () => window.location.hash.replace(/^#\/?/, ''),
  );
}

function DesignBookApp() {
  const path = useHashPath();
  const [query, setQuery] = useState('');
  const [kit, setKit] = useState<KitPreset>('default');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [accent, setAccent] = useState('');
  const [revision, setRevision] = useState(0);
  const [actions, setActions] = useState<ActionEntry[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.kit = kit;
    if (theme === 'dark') root.dataset.theme = 'dark';
    else delete root.dataset.theme;
    if (accent) {
      root.style.setProperty('--dd-accent', accent);
      root.style.setProperty('--dd-accent-soft', `color-mix(in srgb, ${accent} 15%, transparent)`);
    } else {
      root.style.removeProperty('--dd-accent');
      root.style.removeProperty('--dd-accent-soft');
    }
    setRevision((prev) => prev + 1);
  }, [kit, theme, accent]);

  const log = useCallback((action: string, detail?: string) => {
    const time = new Date().toTimeString().slice(0, 8);
    setActions((prev) => [{ id: Date.now() + Math.random(), time, action, detail }, ...prev.slice(0, 49)]);
  }, []);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return allStories;
    return allStories.filter(
      (story) => story.title.toLowerCase().includes(keyword) || story.description.toLowerCase().includes(keyword),
    );
  }, [query]);

  const sections = STORY_GROUPS.map((group) => ({
    group,
    stories: filtered.filter((story) => story.group === group.id),
  })).filter((section) => section.stories.length > 0);

  const current = allStories.find((story) => `${story.group}/${story.id}` === path) ?? allStories[0];

  return (
    <div className="sb-shell">
      <aside className="sb-sidebar">
        <a className="sb-brand" href="#/">
          design-kit <span>book</span>
        </a>
        <input
          type="search"
          className="sb-filter"
          placeholder="인자·조각 검색..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <nav>
          {sections.map(({ group, stories }) => (
            <div key={group.id}>
              <div className="sb-group-title">{group.title}</div>
              {stories.map((story) => {
                const href = `#/${story.group}/${story.id}`;
                return (
                  <a
                    key={href}
                    href={href}
                    className="sb-nav-link"
                    data-active={story === current}
                  >
                    {story.title}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <div className="sb-main">
        <header className="sb-topbar">
          <div className="sb-topbar-group">
            <span className="sb-topbar-label">Kit 프리셋</span>
            {KITS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="sb-pill-btn"
                aria-pressed={kit === item.id}
                onClick={() => {
                  setKit(item.id);
                  log('Kit.preset', item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="sb-topbar-group">
            <span className="sb-topbar-label">테마</span>
            <button
              type="button"
              className="sb-pill-btn"
              aria-pressed={theme === 'light'}
              onClick={() => setTheme('light')}
            >
              Light
            </button>
            <button
              type="button"
              className="sb-pill-btn"
              aria-pressed={theme === 'dark'}
              onClick={() => setTheme('dark')}
            >
              Dark
            </button>
          </div>

          <div className="sb-topbar-group">
            <span className="sb-topbar-label">강조색</span>
            {ACCENTS.map((item) => (
              <button
                key={item.name}
                type="button"
                title={item.name}
                aria-label={`강조색 ${item.name}`}
                aria-pressed={accent === item.value}
                className="sb-accent-dot"
                style={{ backgroundColor: item.color }}
                onClick={() => setAccent(item.value)}
              />
            ))}
          </div>
        </header>

        <main className="sb-content">
          {current && (
            <div key={`${current.group}/${current.id}`}>
              <div className="sb-header">
                <h1>{current.title}</h1>
                <p>{current.description}</p>
                <code className="sb-import">{current.importPath}</code>
              </div>
              {current.render({ kit, theme, revision, log })}
            </div>
          )}
        </main>

        <footer className="sb-actions">
          <div className="sb-actions-head">
            <span>Actions ({actions.length})</span>
            <button type="button" className="sb-pill-btn" onClick={() => setActions([])}>
              지우기
            </button>
          </div>
          <div className="sb-actions-body">
            {actions.length === 0 ? (
              <div className="sb-action-time">컴포넌트를 조작하거나 프리셋을 바꾸면 기록됩니다.</div>
            ) : (
              actions.map((entry) => (
                <div key={entry.id} className="sb-action-line">
                  <span className="sb-action-time">{entry.time}</span>
                  <span className="sb-action-name">{entry.action}</span>
                  {entry.detail && <span>{entry.detail}</span>}
                </div>
              ))
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesignBookApp />
  </StrictMode>,
);
