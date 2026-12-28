import { Button } from 'design-kit/core/inputs/button';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Folder,
  FolderOpen,
  Layers,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { ComposerSettingsState, EditorScopeMode, TabContextMode } from '../headless/composerTypes';
import './agentUi.css';

type SlotId = 'tabs' | 'scope' | 'resources';

export interface ComposerSettingsBarProps {
  readonly state: ComposerSettingsState;
  readonly onChangeTabMode: (mode: TabContextMode) => void;
  readonly onToggleTabPaths: (paths: readonly string[], on: boolean) => void;
  readonly onChangeScopeMode: (mode: EditorScopeMode) => void;
  readonly onClearScopePin?: () => void;
  readonly onToggleSources: (on: boolean) => void;
  readonly onToggleResourceFolder: (folder: string) => void;
  readonly onAddExternalFolder: (absPath: string) => void;
  readonly onRemoveExternalFolder: (absPath: string) => void;
}

const SCOPE_LABELS: Record<'markdown' | 'outline', Record<EditorScopeMode, { readonly label: string; readonly hint: string }>> = {
  markdown: {
    selection: { label: '선택 구간만', hint: '현재 드래그·선택한 Markdown 구간만 수정 허용' },
    section: { label: '현재 섹션', hint: '커서가 위치한 헤딩(#) 섹션 하위만 수정 허용' },
    document: { label: '문서 전체', hint: '열린 .md 문서 전체 수정 허용' },
    off: { label: '문서 끔', hint: '문서를 읽지도 수정하지도 않음' },
  },
  outline: {
    selection: { label: '선택 불릿만', hint: '선택한 불릿과 하위 노드만 수정 허용' },
    section: { label: '현재 서브트리', hint: '집중한 브랜치 하위만 수정 허용' },
    document: { label: '아웃라인 전체', hint: '열린 .outline 파일 전체 수정 허용' },
    off: { label: '문서 끔', hint: '아웃라인 수정 차단' },
  },
};

/**
 * 입력창 위 3슬롯 설정바 (열린 탭 · 고칠 범위 · 리소스 — 순수 Markdown/Outline/리소스 전용).
 */
export function ComposerSettingsBar({
  state,
  onChangeTabMode,
  onToggleTabPaths,
  onChangeScopeMode,
  onClearScopePin,
  onToggleSources,
  onToggleResourceFolder,
  onAddExternalFolder,
  onRemoveExternalFolder,
}: ComposerSettingsBarProps) {
  const [openSlot, setOpenSlot] = useState<SlotId | null>(null);
  const [folderQuery, setFolderQuery] = useState('');
  const [extInput, setExtInput] = useState('');
  const [extError, setExtError] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggle = (slot: SlotId) => setOpenSlot((cur) => (cur === slot ? null : slot));

  const selectedTabSet = new Set(state.selectedTabPaths);
  const activeTabCount =
    state.tabContextMode === 'off'
      ? 0
      : state.tabContextMode === 'manual'
        ? state.selectedTabPaths.length
        : (state.tabGroups.find((g) => g.active)?.tabs.length ?? state.ungroupedTabs.length);

  const scopeLabels = SCOPE_LABELS[state.scopeKind];
  const resourceCount = state.sourcesOn ? state.selectedResourceFolders.length + state.externalFolders.length : 0;

  const filteredFolders = folderQuery.trim()
    ? state.workspaceFolders.filter(
        (f) => f.name.toLowerCase().includes(folderQuery.toLowerCase()) || f.path.toLowerCase().includes(folderQuery.toLowerCase()),
      )
    : state.workspaceFolders;

  return (
    <div className="agent-settings-bar" data-testid="composer-settings-bar">
      <div className="agent-settings-slots">
        <button
          type="button"
          className="agent-settings-pill"
          data-active={openSlot === 'tabs' || activeTabCount > 0 ? 'true' : undefined}
          onClick={() => toggle('tabs')}
        >
          <Layers size={12} />
          <span>열린 탭</span>
          <span className="agent-settings-count">{state.tabContextMode === 'off' ? '끔' : activeTabCount}</span>
        </button>

        <button
          type="button"
          className="agent-settings-pill"
          data-active={openSlot === 'scope' || state.scopeMode !== 'off' ? 'true' : undefined}
          onClick={() => toggle('scope')}
        >
          <Crosshair size={12} />
          <span>{state.pinnedScopeLabel ? `📌 ${state.pinnedScopeLabel}` : scopeLabels[state.scopeMode].label}</span>
        </button>

        <button
          type="button"
          className="agent-settings-pill"
          data-active={openSlot === 'resources' || resourceCount > 0 ? 'true' : undefined}
          onClick={() => toggle('resources')}
        >
          <FolderOpen size={12} />
          <span>리소스</span>
          <span className="agent-settings-count">{state.sourcesOn ? resourceCount : '끔'}</span>
        </button>
      </div>

      {openSlot === 'tabs' && (
        <div className="agent-settings-popover" data-testid="settings-popover-tabs">
          <div className="agent-settings-mode-row">
            {(
              [
                ['active-group', '활성 그룹 자동'],
                ['manual', '직접 고르기'],
                ['off', '끔'],
              ] as const
            ).map(([mode, label]) => (
              <Button
                key={mode}
                size="xs"
                variant={state.tabContextMode === mode ? 'primary' : 'ghost'}
                onClick={() => onChangeTabMode(mode)}
              >
                {label}
              </Button>
            ))}
          </div>

          {state.tabGroups.map((g) => {
            const paths = g.tabs.map((t) => t.path);
            const checkedCount = paths.filter((p) => selectedTabSet.has(p)).length;
            const allChecked = paths.length > 0 && checkedCount === paths.length;
            const someChecked = checkedCount > 0 && !allChecked;
            const isCollapsed = Boolean(collapsedGroups[g.id]);
            return (
              <div key={g.id} className="agent-settings-group">
                <div className="agent-settings-group-head">
                  <button
                    type="button"
                    className="agent-settings-icon-btn"
                    onClick={() => setCollapsedGroups((prev) => ({ ...prev, [g.id]: !prev[g.id] }))}
                    aria-label={isCollapsed ? '펼치기' : '접기'}
                  >
                    {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                  </button>
                  <button
                    type="button"
                    className="agent-settings-check-row"
                    onClick={() => onToggleTabPaths(paths, !allChecked)}
                  >
                    <span className="agent-checkbox" data-checked={allChecked || someChecked ? 'true' : undefined}>
                      {allChecked ? <Check size={10} /> : someChecked ? <Minus size={10} /> : null}
                    </span>
                    <span className="agent-tab-dot" style={{ backgroundColor: g.color }} />
                    <span className="agent-settings-row-label">{g.title}</span>
                    {g.active && <span className="agent-settings-tag">활성</span>}
                    <span className="agent-settings-meta">
                      {checkedCount}/{paths.length}
                    </span>
                  </button>
                </div>
                {!isCollapsed &&
                  g.tabs.map((t) => {
                    const checked = selectedTabSet.has(t.path);
                    return (
                      <button
                        key={t.tabId}
                        type="button"
                        className="agent-settings-check-row agent-settings-indent"
                        onClick={() => onToggleTabPaths([t.path], !checked)}
                      >
                        <span className="agent-checkbox" data-checked={checked ? 'true' : undefined}>
                          {checked && <Check size={10} />}
                        </span>
                        <span className="agent-settings-row-label">{t.title}</span>
                        {t.active && <span className="agent-settings-tag">현재</span>}
                      </button>
                    );
                  })}
              </div>
            );
          })}

          {state.ungroupedTabs.length > 0 && (
            <div className="agent-settings-group">
              <div className="agent-settings-subhead">그룹 외 탭</div>
              {state.ungroupedTabs.map((t) => {
                const checked = selectedTabSet.has(t.path);
                return (
                  <button
                    key={t.tabId}
                    type="button"
                    className="agent-settings-check-row"
                    onClick={() => onToggleTabPaths([t.path], !checked)}
                  >
                    <span className="agent-checkbox" data-checked={checked ? 'true' : undefined}>
                      {checked && <Check size={10} />}
                    </span>
                    <span className="agent-settings-row-label">{t.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {openSlot === 'scope' && (
        <div className="agent-settings-popover" data-testid="settings-popover-scope">
          <div className="agent-settings-subhead">
            {state.scopeKind === 'outline' ? 'Outline (.outline) 수정 범위' : 'Markdown (.md) 수정 범위'}
            {state.activeDocumentLabel ? ` · ${state.activeDocumentLabel}` : ''}
          </div>
          {(['selection', 'section', 'document', 'off'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className="agent-settings-option"
              data-selected={state.scopeMode === mode ? 'true' : undefined}
              onClick={() => onChangeScopeMode(mode)}
            >
              <span className="agent-settings-option-label">{scopeLabels[mode].label}</span>
              <span className="agent-settings-option-hint">{scopeLabels[mode].hint}</span>
            </button>
          ))}
          {state.pinnedScopeLabel && onClearScopePin && (
            <div className="agent-settings-pin-bar">
              <span>📌 고정됨: {state.pinnedScopeLabel}</span>
              <Button size="xs" variant="ghost" onClick={onClearScopePin}>
                해제
              </Button>
            </div>
          )}
        </div>
      )}

      {openSlot === 'resources' && (
        <div className="agent-settings-popover" data-testid="settings-popover-resources">
          <button
            type="button"
            className="agent-settings-option"
            data-selected={state.sourcesOn ? 'true' : undefined}
            onClick={() => onToggleSources(!state.sourcesOn)}
          >
            <span className="agent-settings-option-label">이 대화에 리소스 사용</span>
            <span className="agent-settings-option-hint">끄면 리소스 검색·열람 도구를 차단합니다</span>
          </button>

          {state.selectedResourceFolders.length > 0 && (
            <div className="agent-settings-chips">
              {state.selectedResourceFolders.map((f) => (
                <span key={f || '/'} className="agent-mini-chip">
                  <span>{f || '워크스페이스 전체'}</span>
                  <button type="button" onClick={() => onToggleResourceFolder(f)} aria-label="해제">
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <input
            className="agent-settings-search"
            value={folderQuery}
            onChange={(e) => setFolderQuery(e.target.value)}
            placeholder="워크스페이스 폴더 검색"
          />

          <div className="agent-settings-list">
            {filteredFolders.map((f) => {
              const checked = state.selectedResourceFolders.includes(f.path);
              return (
                <button
                  key={f.path}
                  type="button"
                  className="agent-settings-check-row"
                  onClick={() => onToggleResourceFolder(f.path)}
                >
                  <span className="agent-checkbox" data-checked={checked ? 'true' : undefined}>
                    {checked && <Check size={10} />}
                  </span>
                  <Folder size={12} />
                  <span className="agent-settings-row-label">{f.name}</span>
                  <span className="agent-settings-meta">{f.fileCount}</span>
                </button>
              );
            })}
          </div>

          <div className="agent-settings-subhead">외부 폴더 (절대 경로 · 읽기 전용)</div>
          {state.externalFolders.map((p) => (
            <div key={p} className="agent-settings-ext-row">
              <FolderOpen size={12} />
              <span className="agent-settings-row-label" title={p}>
                {p}
              </span>
              <button type="button" className="agent-settings-icon-btn" onClick={() => onRemoveExternalFolder(p)} aria-label="제거">
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          <form
            className="agent-settings-ext-form"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = extInput.trim();
              if (!clean) return;
              if (!/^([a-zA-Z]:[\\/]|\/)/.test(clean)) {
                setExtError('절대 경로를 입력하세요 (예: C:/Docs/Spec 또는 /Users/...)');
                return;
              }
              setExtError(null);
              onAddExternalFolder(clean);
              setExtInput('');
            }}
          >
            <input
              className="agent-settings-search"
              value={extInput}
              onChange={(e) => {
                setExtInput(e.target.value);
                if (extError) setExtError(null);
              }}
              placeholder="C:/Docs/Resources"
            />
            <Button size="xs" variant="primary" type="submit">
              <Plus size={12} /> 추가
            </Button>
          </form>
          {extError && <div className="agent-error">{extError}</div>}
        </div>
      )}
    </div>
  );
}
