import { toDisposable, type IDisposable } from '../../../base/common/lifecycle';

export interface Keybinding {
  command: string;
  keys: string;
  when?: string;
}

const NAMES: Readonly<Record<string, string>> = { ctrl: 'mod', cmd: 'mod', meta: 'mod', alt: 'alt', option: 'alt', shift: 'shift' };
const ORDER = ['mod', 'alt', 'shift'];

/** `Shift+Ctrl+s` → `mod+shift+s`. 적는 순서가 달라도 같은 단축키가 된다 */
export function normalizeKeys(keys: string): string {
  const parts = keys.split('+').map((part) => part.trim().toLowerCase());
  const key = parts.pop() || '+';
  const modifiers = [...new Set(parts.filter(Boolean).map((part) => NAMES[part] ?? part))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return [...modifiers, key].join('+');
}

/** 화면에 보일 글 */
export function keysLabel(keys: string, mac: boolean): string {
  const show: Record<string, string> = mac ? { mod: '⌘', alt: '⌥', shift: '⇧' } : { mod: 'Ctrl', alt: 'Alt', shift: 'Shift' };
  return normalizeKeys(keys)
    .split('+')
    .map((part) => show[part] ?? (part.length === 1 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1)))
    .join(mac ? '' : '+');
}

const bindings: Keybinding[] = [];
export const keybindingRegistry = {
  register(binding: Keybinding): IDisposable {
    const own = { ...binding, keys: normalizeKeys(binding.keys) };
    bindings.push(own);
    return toDisposable(() => void bindings.splice(bindings.indexOf(own), 1));
  },
  /** 나중에 등록한 것이 먼저다 */
  find: (keys: string): readonly Keybinding[] => bindings.filter((binding) => binding.keys === keys).reverse(),
};
