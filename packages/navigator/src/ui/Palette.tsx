import './palette.css';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { Dialog } from '@base-ui/react/dialog';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { highlightLabel } from '../core/match';
import { createQueryStore } from '../core/queryStore';
import type { PaletteItem, PaletteProvider } from '../core/types';
import { Highlight } from './Highlight';
import { messagesFor, type Language } from './messages';

export interface PaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 입력의 앞 글자(prefix)가 가장 길게 맞는 쪽이 맡는다 */
  providers: readonly PaletteProvider[];
  /** 열 때 미리 넣어 둘 글. 명령만 열려면 '>' */
  initialQuery?: string;
  /** 최근에 쓴 항목의 id. 입력이 비었을 때 맨 위에 모아 보인다. 기억하고 저장하는 일은 앱이 한다 */
  recentIds?: readonly string[];
  onRun?: (item: PaletteItem) => void;
  /** 닫힌 뒤에 실행이 실패했을 때 */
  onRunError?: (error: unknown, item: PaletteItem) => void;
  renderIcon?: (item: PaletteItem) => ReactNode;
  language?: Language;
}

interface Group {
  value: string;
  items: PaletteItem[];
}

const pick = (providers: readonly PaletteProvider[], input: string) =>
  providers.filter((provider) => input.startsWith(provider.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];

function toGroups(items: readonly PaletteItem[], recentIds: readonly string[], recentLabel: string): Group[] {
  const recent = recentIds.flatMap((id) => items.find((item) => item.id === id) ?? []);
  const groups = new Map<string, PaletteItem[]>();
  if (recent.length > 0) groups.set(recentLabel, recent);
  for (const item of items) {
    if (recent.includes(item)) continue;
    const name = item.group ?? '';
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups].map(([value, grouped]) => ({ value, items: grouped }));
}

export function Palette({ open, onOpenChange, ...rest }: PaletteProps) {
  const text = messagesFor(rest.language ?? 'ko');
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="dd-nav-palette-backdrop" />
        <Dialog.Viewport className="dd-nav-palette-viewport">
          <Dialog.Popup aria-label={text.palette} className="dd-nav-palette" data-dd-kit>
            <PaletteBody onOpenChange={onOpenChange} {...rest} />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// 열 때마다 새로 만들어져 앞서 입력한 글과 결과가 남지 않는다
function PaletteBody({ onOpenChange, providers, initialQuery = '', recentIds = [], onRun, onRunError, renderIcon, language = 'ko' }: Omit<PaletteProps, 'open'>) {
  const text = messagesFor(language);
  const [input, setInput] = useState(initialQuery);
  const provider = pick(providers, input);
  const query = provider ? input.slice(provider.prefix.length).trimStart() : '';

  const [store] = useState(() =>
    createQueryStore(async ({ from, text: asked }: { from: PaletteProvider; text: string }, signal) => ({ from, text: asked, items: await from.getItems(asked, signal) })),
  );
  const state = useSyncExternalStore(store.subscribe, store.getState);
  useEffect(() => {
    if (provider) store.ask({ from: provider, text: query });
    else store.clear();
  }, [store, provider, query]);
  useEffect(() => () => store.clear(), [store]);

  // 다른 Provider의 답은 남겨 두지 않는다. 파일 목록에서 명령을 실행하면 안 된다
  const answer = state.result?.from === provider ? state.result : null;
  const groups = useMemo(() => (answer ? toGroups(answer.items, answer.text ? [] : recentIds, text.recent) : []), [answer, recentIds, text]);

  const run = async (item: PaletteItem) => {
    if (item.disabled || !answer) return;
    onOpenChange(false);
    onRun?.(item);
    try {
      await answer.from.run(item);
    } catch (error) {
      onRunError?.(error, item);
    }
  };

  return (
    <Autocomplete.Root
      items={groups}
      mode="none"
      inline
      open
      autoHighlight="always"
      value={input}
      onValueChange={(value, details) => {
        // 항목을 고를 때 이름으로 입력을 채우려는 것은 무시한다
        if (details.reason !== 'item-press') setInput(value);
      }}
      itemToStringValue={(item: PaletteItem) => item.label}
    >
      <div className="dd-nav-palette-input">
        <Search size={16} />
        <Autocomplete.Input autoFocus aria-label={text.palette} placeholder={provider?.placeholder ?? text.palettePlaceholder} />
      </div>
      <Autocomplete.List className="dd-nav-palette-list" aria-busy={state.status === 'loading'}>
        {(group: Group) => (
          <Autocomplete.Group key={group.value} items={group.items}>
            {group.value && <Autocomplete.GroupLabel className="dd-nav-palette-group">{group.value}</Autocomplete.GroupLabel>}
            <Autocomplete.Collection>
              {(item: PaletteItem) => (
                <Autocomplete.Item key={item.id} value={item} disabled={item.disabled} className="dd-nav-palette-item" onClick={() => void run(item)}>
                  {renderIcon?.(item)}
                  <span className="dd-nav-palette-label">
                    <Highlight text={item.label} ranges={highlightLabel(answer?.text ?? '', item.label)} />
                    {item.detail && <span className="dd-nav-detail">{item.detail}</span>}
                  </span>
                  {item.shortcut && <span className="dd-nav-palette-shortcut">{item.shortcut}</span>}
                </Autocomplete.Item>
              )}
            </Autocomplete.Collection>
          </Autocomplete.Group>
        )}
      </Autocomplete.List>
      {state.status === 'error' ? (
        <p className="dd-nav-note" role="alert">
          {text.loadFailed}: {state.error}
        </p>
      ) : (
        groups.length === 0 && (
          <p className="dd-nav-note" role="status">
            {state.status === 'loading' ? text.loading : text.paletteEmpty}
          </p>
        )
      )}
    </Autocomplete.Root>
  );
}
