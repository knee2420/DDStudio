import { Pressable } from 'design-kit/core/inputs/pressable';
import { ContextMenu } from 'design-kit/core/overlays/context-menu';
import type { IDockviewPanelHeaderProps } from 'dockview-react';
import { Pin, X } from 'lucide-react';
import { createContext, useContext, useEffect, useState } from 'react';
import type { PanelIconKey } from '../common/panelRegistry';
import { renderPanelIcon } from './icons';

export interface TabAccent {
  tone: 'agent' | 'accent';
  pulse?: boolean;
  label?: string;
}

export const TabAccentContext = createContext<ReadonlyMap<string, TabAccent> | undefined>(undefined);

export interface TabParamsMeta {
  iconKey?: PanelIconKey;
  dirty?: boolean;
  pinned?: boolean;
  preview?: boolean;
  uri?: string;
}

export interface CustomTabContextCallbacks {
  onClosePanel?: (panelId: string) => void;
  onCloseOthers?: (panelId: string) => void;
  onCloseRight?: (panelId: string) => void;
  onCloseAll?: (panelId: string) => void;
  onSplitDown?: (panelId: string) => void;
  onSplitRight?: (panelId: string) => void;
  onTogglePin?: (panelId: string) => void;
  onFloatGroup?: (panelId: string) => void;
  onPopoutGroup?: (panelId: string) => void;
}

export function createCustomTab(callbacks: CustomTabContextCallbacks = {}) {
  return function CustomTab(props: IDockviewPanelHeaderProps<TabParamsMeta>) {
    const [title, setTitle] = useState(props.api.title ?? props.api.id);
    const meta = (props.params ?? {}) as TabParamsMeta;
    const accents = useContext(TabAccentContext);
    const accent = accents?.get(props.api.id) ?? (typeof meta.uri === 'string' ? accents?.get(meta.uri) : undefined);

    useEffect(() => {
      setTitle(props.api.title ?? props.api.id);
      const sub = props.api.onDidTitleChange((e) => setTitle(e.title));
      return () => sub.dispose();
    }, [props.api]);

    const handleClose = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (callbacks.onClosePanel) {
        callbacks.onClosePanel(props.api.id);
      } else {
        props.api.close();
      }
    };

    return (
      <ContextMenu.Root>
        <ContextMenu.Trigger
          render={(triggerProps) => (
            <div
              {...triggerProps}
              className="dd-ws-tab"
              data-preview={meta.preview ? 'true' : undefined}
              data-pinned={meta.pinned ? 'true' : undefined}
              data-accent={accent?.tone}
              data-accent-pulse={accent?.pulse || undefined}
              title={accent?.label}
            >
              <span className="dd-ws-tab-icon">{renderPanelIcon(meta.iconKey, 13)}</span>
              <span className="dd-ws-tab-title">{title}</span>
              {meta.pinned && <Pin size={11} className="dd-ws-tab-pin" aria-label="고정됨" />}
              {meta.dirty && <span className="dd-ws-tab-dirty" aria-label="저장되지 않음" />}
              {!meta.pinned && (
                <Pressable
                  className="dd-ws-tab-close"
                  aria-label={`${title} 탭 닫기`}
                  onClick={handleClose}
                >
                  <X size={12} />
                </Pressable>
              )}
            </div>
          )}
        />
        <ContextMenu.Portal>
          <ContextMenu.Positioner>
            <ContextMenu.Popup>
              <ContextMenu.Item
                onClick={() => (callbacks.onClosePanel ? callbacks.onClosePanel(props.api.id) : props.api.close())}
              >
                탭 닫기
              </ContextMenu.Item>
              {callbacks.onCloseOthers && (
                <ContextMenu.Item onClick={() => callbacks.onCloseOthers?.(props.api.id)}>
                  다른 탭 모두 닫기
                </ContextMenu.Item>
              )}
              {callbacks.onCloseRight && <ContextMenu.Item onClick={() => callbacks.onCloseRight?.(props.api.id)}>오른쪽 탭 닫기</ContextMenu.Item>}
              {callbacks.onCloseAll && <ContextMenu.Item onClick={() => callbacks.onCloseAll?.(props.api.id)}>모두 닫기</ContextMenu.Item>}
              <ContextMenu.Separator />
              {callbacks.onSplitRight && (
                <ContextMenu.Item onClick={() => callbacks.onSplitRight?.(props.api.id)}>
                  오른쪽으로 분할
                </ContextMenu.Item>
              )}
              {callbacks.onSplitDown && <ContextMenu.Item onClick={() => callbacks.onSplitDown?.(props.api.id)}>아래로 분할</ContextMenu.Item>}
              {callbacks.onTogglePin && (
                <ContextMenu.Item onClick={() => callbacks.onTogglePin?.(props.api.id)}>
                  {meta.pinned ? '탭 고정 해제' : '탭 고정'}
                </ContextMenu.Item>
              )}
              {callbacks.onFloatGroup && (
                <ContextMenu.Item onClick={() => callbacks.onFloatGroup?.(props.api.id)}>
                  플로팅 창으로 분리
                </ContextMenu.Item>
              )}
              {callbacks.onPopoutGroup && (
                <ContextMenu.Item onClick={() => callbacks.onPopoutGroup?.(props.api.id)}>
                  새 창(Popout)으로 분리
                </ContextMenu.Item>
              )}
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    );
  };
}
