import { useEditorState } from '@blocknote/react';
import { useEffect, useRef, useState } from 'react';
import { message } from '../../../browser/messages';
import { ViewFrame } from '../../../browser/ViewFrame';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { getProperties, type PropertyValue } from '../common/frontmatter';
import { parseProperty, PROPERTY_KINDS, propertyKind, type PropertyKind } from '../common/propertyKind';
import './propertiesView.css';

/** 문서 속성(frontmatter). 앱이 문서 위에 놓는다. 속성이 없으면 추가 버튼만 보인다 */
export function PropertiesView({ editor }: { editor: DocumentEditor }) {
  const { services } = editor;
  const { source, editable } = useEditorState({
    editor,
    selector: () => ({ source: editor.state.doc.attrs.frontmatter as string, editable: editor.isEditable }),
    equalityFn: (a, b) => b !== null && a.source === b.source && a.editable === b.editable,
  });
  const [adding, setAdding] = useState(false);
  const properties = source ? getProperties(editor) : {};

  // 맨 위에서 ---를 쳐서 빈 속성이 생기면 바로 이름을 받는다
  const empty = source !== '' && properties !== null && Object.keys(properties).length === 0;
  useEffect(() => {
    if (empty && editor.isEditable) setAdding(true);
  }, [empty, editor]);

  useEffect(() => {
    const { dom } = editor.view;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ';' || !(event.ctrlKey || event.metaKey) || !editor.isEditable) return;
      event.preventDefault();
      setAdding(true);
    };
    dom.addEventListener('keydown', onKeyDown);
    return () => dom.removeEventListener('keydown', onKeyDown);
  }, [editor]);

  if (properties === null) return <p className="dd-controls dd-properties">{message(services, 'properties.invalid')}</p>;
  const entries = Object.entries(properties);
  if (!editable && entries.length === 0) return null;

  return (
    <ViewFrame editor={editor} view="properties" className="dd-controls dd-properties">
      {entries.map(([name, value]) => {
        const kind = propertyKind(name, value);
        return (
          <div key={name} className="dd-property">
            <span>{name}</span>
            {kind ? <PropertyInput name={name} kind={kind} value={value} readOnly={!editable} onChange={(next) => editor.commands.setProperties({ [name]: next })} /> : <code>{JSON.stringify(value)}</code>}
            {editable && (
              <button type="button" aria-label={`${message(services, 'properties.remove')}: ${name}`} onClick={() => editor.commands.setProperties({ [name]: undefined })}>
                ×
              </button>
            )}
          </div>
        );
      })}
      {editable &&
        (adding ? (
          <NewProperty
            editor={editor}
            onDone={(name, kind) => {
              setAdding(false);
              if (name) editor.commands.addProperty({ name, kind });
            }}
          />
        ) : (
          <button type="button" className="dd-property-add" onClick={() => setAdding(true)}>
            + {message(services, 'properties.add')}
          </button>
        ))}
    </ViewFrame>
  );
}

function NewProperty({ editor, onDone }: { editor: DocumentEditor; onDone: (name: string, kind: PropertyKind) => void }) {
  const { services } = editor;
  const [name, setName] = useState('');
  const [kind, setKind] = useState<PropertyKind>('text');
  return (
    <form
      className="dd-property"
      onSubmit={(event) => {
        event.preventDefault();
        onDone(name.trim(), kind);
      }}
      onKeyDown={(event) => event.key === 'Escape' && onDone('', kind)}
    >
      <input autoFocus value={name} placeholder={message(services, 'properties.name')} aria-label={message(services, 'properties.name')} onChange={(event) => setName(event.target.value)} />
      <select value={kind} aria-label={message(services, 'properties.kind')} onChange={(event) => setKind(event.target.value as PropertyKind)}>
        {PROPERTY_KINDS.map((option) => (
          <option key={option} value={option}>
            {message(services, `kind.${option}`)}
          </option>
        ))}
      </select>
      <button type="submit">{message(services, 'properties.add')}</button>
    </form>
  );
}

interface PropertyInputProps {
  name: string;
  kind: PropertyKind;
  value: PropertyValue;
  readOnly: boolean;
  onChange: (value: PropertyValue) => void;
}

/** 입력을 마칠 때(초점이 나가거나 Enter) 한 번 바꾼다. 글자마다 바꾸면 되돌리기가 잘게 쪼개진다 */
function PropertyInput({ name, kind, value, readOnly, onChange }: PropertyInputProps) {
  const shown = Array.isArray(value) ? value.join(', ') : String(value ?? '');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.value = shown;
  }, [shown]);

  if (kind === 'checkbox') return <input type="checkbox" aria-label={name} checked={value === true} disabled={readOnly} onChange={(event) => onChange(event.target.checked)} />;

  const commit = () => {
    const text = input.current!.value;
    if (text !== shown) onChange(parseProperty(kind, text));
  };
  const type = { number: 'number', date: 'date', datetime: 'datetime-local' }[kind as string] ?? 'text';
  return <input ref={input} type={type} aria-label={name} defaultValue={shown} readOnly={readOnly} onBlur={commit} onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} />;
}
