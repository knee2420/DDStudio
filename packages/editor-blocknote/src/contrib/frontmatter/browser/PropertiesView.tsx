import { useEditorState } from '@blocknote/react';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { OptionSelect } from 'design-kit/core/inputs/select';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { message } from '../../../browser/messages';
import { ViewFrame } from '../../../browser/ViewFrame';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import type { EditorServices } from '../../../common/services';
import { getProperties, type PropertyValue } from '../common/frontmatter';
import { parseProperty, PROPERTY_KINDS, propertyKind, type PropertyKind } from '../common/propertyKind';
import './propertiesView.css';

export interface PropertiesViewProps {
  editor: DocumentEditor;
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

/** 문서 속성(frontmatter). 앱이 문서 위에 놓는다. 속성이 없으면 추가 버튼만 보인다 */
export function PropertiesView({ editor, collapsed, defaultCollapsed = false, onCollapsedChange }: PropertiesViewProps) {
  const { services } = editor;
  const { source, editable } = useEditorState({
    editor,
    selector: () => ({ source: editor.state.doc.attrs.frontmatter as string, editable: editor.isEditable }),
    equalityFn: (a, b) => b !== null && a.source === b.source && a.editable === b.editable,
  });
  const [innerCollapsed, setInnerCollapsed] = useState(defaultCollapsed);
  const isCollapsed = collapsed ?? innerCollapsed;
  const setCollapsed = (next: boolean) => {
    if (next) setMenuFor(null);
    if (collapsed === undefined) setInnerCollapsed(next);
    onCollapsedChange?.(next);
  };
  const onCollapsedRef = useRef(onCollapsedChange);
  onCollapsedRef.current = onCollapsedChange;

  const [adding, setAdding] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState<string | null>(null);
  const [kindOverrides, setKindOverrides] = useState<Record<string, PropertyKind>>({});
  const properties = source ? getProperties(editor) : {};

  // 맨 위에서 ---를 쳐서 빈 속성이 생기면 바로 이름을 받는다
  const empty = source !== '' && properties !== null && Object.keys(properties).length === 0;
  useEffect(() => {
    if (!empty || !editor.isEditable) return;
    setAdding(true);
    setInnerCollapsed(false);
    onCollapsedRef.current?.(false);
  }, [empty, editor]);

  useEffect(() => {
    const { dom } = editor.view;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== ';' || !(event.ctrlKey || event.metaKey) || !editor.isEditable) return;
      event.preventDefault();
      setAdding(true);
      setInnerCollapsed(false);
      onCollapsedRef.current?.(false);
    };
    dom.addEventListener('keydown', onKeyDown);
    return () => dom.removeEventListener('keydown', onKeyDown);
  }, [editor]);

  useEffect(() => {
    if (!menuFor) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as Element | null)?.closest('.dd-property-name')) setMenuFor(null);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setMenuFor(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuFor]);

  if (properties === null) return <p className="dd-controls dd-properties">{message(services, 'properties.invalid')}</p>;
  const entries = Object.entries(properties);
  if (!editable && entries.length === 0) return null;

  const existingNames = new Set(entries.map(([key]) => key));

  const resolveKind = (name: string, value: PropertyValue): PropertyKind | null => {
    const inferred = propertyKind(name, value);
    if ((value === '' || value === null || value === undefined) && kindOverrides[name]) return kindOverrides[name]!;
    return inferred;
  };

  const duplicateProperty = (name: string, value: PropertyValue, kind: PropertyKind | null) => {
    let index = 2;
    while (existingNames.has(`${name} (${index})`)) index += 1;
    const copyName = `${name} (${index})`;
    editor.commands.setProperties({ [copyName]: structuredClone(value) });
    if (kind) setKindOverrides((prev) => ({ ...prev, [copyName]: kind }));
    setMenuFor(null);
  };

  const changeKind = (name: string, value: PropertyValue, nextKind: PropertyKind) => {
    setKindOverrides((prev) => ({ ...prev, [name]: nextKind }));
    editor.commands.setProperties({ [name]: convertValue(value, nextKind) });
    setMenuFor(null);
  };

  return (
    <ViewFrame editor={editor} view="properties" className="dd-controls dd-properties" data-collapsed={isCollapsed || undefined}>
      {(entries.length > 0 || adding) && (
        <PropertiesToggle title={message(services, 'properties.title')} count={entries.length} isCollapsed={isCollapsed} onClick={() => setCollapsed(!isCollapsed)} />
      )}
      {!isCollapsed && entries.map(([name, value]) => {
        const kind = resolveKind(name, value);
        const isMenuOpen = menuFor === name;
        const isRenaming = renaming === name;
        return (
          <div
            key={name}
            className="dd-property"
            data-dragging={dragging === name || undefined}
            data-drop-target={dropOver === name && dragging !== name ? true : undefined}
            onDragOver={(event) => {
              if (!editable || !dragging || dragging === name) return;
              event.preventDefault();
              setDropOver(name);
            }}
            onDragLeave={() => {
              if (dropOver === name) setDropOver(null);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragging && dragging !== name) editor.commands.moveProperty({ from: dragging, to: name });
              setDragging(null);
              setDropOver(null);
            }}
          >
            <div className="dd-property-name" data-menu-open={isMenuOpen || undefined}>
              {editable && (
                <span
                  className="dd-property-drag"
                  draggable
                  title={message(services, 'properties.drag')}
                  aria-hidden
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', name);
                    setDragging(name);
                    setMenuFor(null);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setDropOver(null);
                  }}
                >
                  <GripIcon />
                </span>
              )}
              {isRenaming ? (
                <RenameInput
                  initial={name}
                  label={message(services, 'properties.rename')}
                  onCommit={(next) => {
                    setRenaming(null);
                    if (!next || next === name || existingNames.has(next)) return;
                    if (editor.commands.renameProperty({ from: name, to: next }) && kindOverrides[name]) {
                      setKindOverrides((prev) => {
                        const copy = { ...prev, [next]: prev[name]! };
                        delete copy[name];
                        return copy;
                      });
                    }
                  }}
                />
              ) : (
                <PropertyKey name={name} kind={kind} editable={editable} isMenuOpen={isMenuOpen} onClick={() => setMenuFor(isMenuOpen ? null : name)} />
              )}

              {editable && isMenuOpen && (
                <div className="dd-property-menu" role="menu" aria-label={name}>
                  <Pressable
                    role="menuitem"
                    onClick={() => {
                      setMenuFor(null);
                      setRenaming(name);
                    }}
                  >
                    {message(services, 'properties.rename')}
                  </Pressable>
                  <div className="dd-property-menu-sep" />
                  <div className="dd-property-menu-label">{message(services, 'properties.kind')}</div>
                  <div className="dd-property-kind-grid">
                    {PROPERTY_KINDS.map((option) => (
                      <Pressable
                        key={option}
                        role="menuitem"
                        aria-current={kind === option || undefined}
                        onClick={() => changeKind(name, value, option)}
                      >
                        <PropertyKindIcon kind={option} />
                        <span>{message(services, `kind.${option}`)}</span>
                      </Pressable>
                    ))}
                  </div>
                  <div className="dd-property-menu-sep" />
                  <Pressable role="menuitem" onClick={() => duplicateProperty(name, value, kind)}>
                    {message(services, 'properties.duplicate')}
                  </Pressable>
                  <Pressable
                    role="menuitem"
                    data-variant="danger"
                    onClick={() => {
                      setMenuFor(null);
                      editor.commands.setProperties({ [name]: undefined });
                    }}
                  >
                    {message(services, 'properties.remove')}
                  </Pressable>
                </div>
              )}
            </div>

            <div className="dd-property-value">
              <PropertyField name={name} kind={kind} value={value} placeholder={message(services, 'properties.placeholder')} readOnly={!editable} onChange={(next) => editor.commands.setProperties({ [name]: next })} />
            </div>
          </div>
        );
      })}
      {!isCollapsed && editable &&
        (adding ? (
          <NewProperty
            editor={editor}
            onDone={(name, kind) => {
              setAdding(false);
              if (name) {
                setKindOverrides((prev) => ({ ...prev, [name]: kind }));
                editor.commands.addProperty({ name, kind });
              }
            }}
          />
        ) : (
          <Pressable className="dd-property-add" onClick={() => setAdding(true)}>
            + {message(services, 'properties.add')}
          </Pressable>
        ))}
    </ViewFrame>
  );
}

/** 달라진 속성 하나 */
export interface PropertyDiffRow {
  name: string;
  value: PropertyValue;
  /** 변경의 이름. 요소의 data-change가 된다 */
  change: string | null;
  tone: 'added' | 'removed' | 'modified' | 'moved' | null;
}
export interface PropertiesDiffViewProps {
  /** null은 상대편에만 있는 속성의 자리 */
  rows: ReadonlyArray<PropertyDiffRow | null>;
  services?: EditorServices;
  /** 지금 보고 있는 변경 */
  current?: string | null;
}

/** 문서 속성을 견준 모습. 줄의 모양은 PropertiesView 그대로이고 읽기만 한다 */
export function PropertiesDiffView({ rows, services = {}, current = null }: PropertiesDiffViewProps) {
  const isChanged = rows.some((row) => row === null || row.tone !== null);
  const [isClosed, setClosed] = useState(!isChanged);
  if (rows.length === 0) return null;
  return (
    <div className="dd-controls dd-properties" data-collapsed={isClosed || undefined}>
      <PropertiesToggle title={message(services, 'properties.title')} count={rows.filter((row) => row !== null).length} isCollapsed={isClosed} onClick={() => setClosed(!isClosed)} />
      {!isClosed &&
        rows.map((row, index) => {
          if (!row) return <div key={index} className="dd-property dd-property-empty" />;
          const { name, value, change, tone } = row;
          const kind = propertyKind(name, value);
          return (
            <div key={index} className="dd-property" data-change={change ?? undefined} data-diff={tone ?? undefined} data-current={(change !== null && change === current) || undefined}>
              <div className="dd-property-name">
                <PropertyKey name={name} kind={kind} editable={false} />
              </div>
              <div className="dd-property-value">
                <PropertyField name={name} kind={kind} value={value} placeholder="" readOnly />
              </div>
            </div>
          );
        })}
    </div>
  );
}

function PropertiesToggle({ title, count, isCollapsed, onClick }: { title: string; count: number; isCollapsed: boolean; onClick: () => void }) {
  return (
    <Pressable className="dd-properties-toggle" aria-expanded={!isCollapsed} onClick={onClick}>
      <ChevronIcon />
      <span>{title}</span>
      {isCollapsed && <span className="dd-properties-count">{count}</span>}
    </Pressable>
  );
}

function PropertyKey({ name, kind, editable, isMenuOpen, onClick }: { name: string; kind: PropertyKind | null; editable: boolean; isMenuOpen?: boolean; onClick?: () => void }) {
  return (
    <Pressable className="dd-property-key" disabled={!editable} aria-expanded={editable ? isMenuOpen : undefined} onClick={onClick}>
      <PropertyKindIcon kind={kind} />
      <span>{name}</span>
    </Pressable>
  );
}

function PropertyField({ kind, onChange = () => undefined, ...rest }: Omit<PropertyInputProps, 'kind' | 'onChange'> & { kind: PropertyKind | null; onChange?: PropertyInputProps['onChange'] }) {
  if (kind === null) return <code>{JSON.stringify(rest.value)}</code>;
  return kind === 'list' || kind === 'tags' ? <ChipsInput kind={kind} onChange={onChange} {...rest} /> : <PropertyInput kind={kind} onChange={onChange} {...rest} />;
}

function RenameInput({ initial, label, onCommit }: { initial: string; label: string; onCommit: (next: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Input variant="plain"
      ref={ref}
      autoFocus
      className="dd-property-rename"
      defaultValue={initial}
      aria-label={label}
      onBlur={() => onCommit(ref.current?.value.trim() ?? '')}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        else if (event.key === 'Escape') onCommit('');
      }}
    />
  );
}

function NewProperty({ editor, onDone }: { editor: DocumentEditor; onDone: (name: string, kind: PropertyKind) => void }) {
  const { services } = editor;
  const [name, setName] = useState('');
  const [pickedKind, setPickedKind] = useState<PropertyKind | null>(null);
  const kind: PropertyKind = pickedKind ?? (name.trim() === 'tags' ? 'tags' : 'text');
  return (
    <form
      className="dd-property dd-property-new"
      onSubmit={(event) => {
        event.preventDefault();
        onDone(name.trim(), kind);
      }}
      onKeyDown={(event) => event.key === 'Escape' && onDone('', kind)}
    >
      <div className="dd-property-name">
        <Input variant="plain" autoFocus value={name} placeholder={message(services, 'properties.name')} aria-label={message(services, 'properties.name')} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="dd-property-new-actions">
        <OptionSelect
          label={message(services, 'properties.kind')}
          value={kind}
          options={PROPERTY_KINDS.map((option) => ({ value: option, label: message(services, `kind.${option}`) }))}
          onChange={setPickedKind}
        />
        <Pressable type="submit">{message(services, 'properties.add')}</Pressable>
      </div>
    </form>
  );
}

interface PropertyInputProps {
  name: string;
  kind: PropertyKind;
  value: PropertyValue;
  placeholder: string;
  readOnly: boolean;
  onChange: (value: PropertyValue) => void;
}

/** 입력을 마칠 때(초점이 나가거나 Enter) 한 번 바꾼다. 글자마다 바꾸면 되돌리기가 잘게 쪼개진다 */
function PropertyInput({ name, kind, value, placeholder, readOnly, onChange }: PropertyInputProps) {
  const shown = Array.isArray(value) ? value.join(', ') : String(value ?? '');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.value = shown;
  }, [shown]);

  if (kind === 'checkbox') return <Checkbox aria-label={name} checked={value === true} disabled={readOnly} onCheckedChange={(next) => onChange(next)} />;

  const commit = () => {
    const text = input.current!.value;
    if (text !== shown) onChange(parseProperty(kind, text));
  };
  const type = { number: 'number', date: 'date', datetime: 'datetime-local' }[kind as string] ?? 'text';
  return <Input variant="plain" ref={input} type={type} aria-label={name} placeholder={placeholder} defaultValue={shown} readOnly={readOnly} onBlur={commit} onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} />;
}

function ChipsInput({ name, kind, value, placeholder, readOnly, onChange }: PropertyInputProps) {
  const items = Array.isArray(value) ? value.map(String).filter(Boolean) : value ? [String(value)] : [];
  const input = useRef<HTMLInputElement>(null);

  const commitInput = () => {
    const raw = input.current?.value.trim() ?? '';
    if (!raw) return;
    const added = parseProperty(kind, raw) as string[];
    input.current!.value = '';
    if (added.length > 0) onChange([...items, ...added]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commitInput();
    } else if (event.key === 'Backspace' && !event.currentTarget.value && items.length > 0) {
      event.preventDefault();
      onChange(items.slice(0, -1));
    }
  };

  return (
    <div className="dd-property-chips" data-tag={kind === 'tags' || undefined} onClick={() => !readOnly && input.current?.focus()}>
      {items.map((item, index) => (
        <span key={`${item}-${index}`} className="dd-property-chip">
          <span>{item}</span>
          {!readOnly && (
            <Pressable
              tabIndex={-1}
              aria-label={`${item} 제거`}
              onClick={(event) => {
                event.stopPropagation();
                onChange(items.filter((_, i) => i !== index));
              }}
            >
              ×
            </Pressable>
          )}
        </span>
      ))}
      <Input variant="plain"
        ref={input}
        aria-label={name}
        placeholder={items.length === 0 ? placeholder : undefined}
        readOnly={readOnly}
        onBlur={commitInput}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

function convertValue(value: PropertyValue, kind: PropertyKind): PropertyValue {
  if (kind === 'checkbox') return value === true || value === 'true';
  if (kind === 'number') {
    if (typeof value === 'number') return value;
    const parsed = Number(String(value ?? '').replace(/,/g, ''));
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (kind === 'list' || kind === 'tags') {
    if (Array.isArray(value)) return value.map(String);
    return value ? parseProperty(kind, String(value)) : [];
  }
  if (kind === 'date' || kind === 'datetime') {
    const str = String(value ?? '');
    return propertyKind('', str) === kind ? str : '';
  }
  return Array.isArray(value) ? value.join(', ') : String(value ?? '');
}

const GripIcon = () => (
  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
    <circle cx="5.5" cy="3.5" r="1.2" />
    <circle cx="10.5" cy="3.5" r="1.2" />
    <circle cx="5.5" cy="8" r="1.2" />
    <circle cx="10.5" cy="8" r="1.2" />
    <circle cx="5.5" cy="12.5" r="1.2" />
    <circle cx="10.5" cy="12.5" r="1.2" />
  </svg>
);

function PropertyKindIcon({ kind }: { kind: PropertyKind | null }) {
  const props = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (kind) {
    case 'number':
      return (
        <svg {...props}>
          <line x1="4" y1="9" x2="20" y2="9" />
          <line x1="4" y1="15" x2="20" y2="15" />
          <line x1="10" y1="3" x2="8" y2="21" />
          <line x1="16" y1="3" x2="14" y2="21" />
        </svg>
      );
    case 'checkbox':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'date':
    case 'datetime':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case 'list':
      return (
        <svg {...props}>
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <line x1="3" y1="6" x2="3.01" y2="6" />
          <line x1="3" y1="12" x2="3.01" y2="12" />
          <line x1="3" y1="18" x2="3.01" y2="18" />
        </svg>
      );
    case 'tags':
      return (
        <svg {...props}>
          <path d="M12 2H2v10l9.29 9.29a2.4 2.4 0 0 0 3.42 0l6.58-6.58a2.4 2.4 0 0 0 0-3.42L12 2Z" />
          <path d="M7 7h.01" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="15" y2="12" />
          <line x1="3" y1="18" x2="18" y2="18" />
        </svg>
      );
  }
}

function ChevronIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}
