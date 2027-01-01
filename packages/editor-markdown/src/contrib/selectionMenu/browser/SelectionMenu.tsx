import { Pressable } from 'design-kit/core/inputs/pressable';
import { OptionSelect } from 'design-kit/core/inputs/select';
import { posToDOMRect } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { Input } from 'design-kit/core/inputs/input';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import { useState } from 'react';
import { floatingPanel, type FloatingPanelProps } from '../../../browser/floatingPanel';
import type { MenuItem } from '../../../common/menuItem';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import './selectionMenu.css';

const MARKS = [
  ['bold', 'B'],
  ['italic', 'I'],
  ['underline', 'U'],
  ['strike', 'S'],
  ['code', '<>'],
] as const;

function SelectionMenuPanel({ editor, items }: FloatingPanelProps & { items: MenuItem[] }) {
  const services = servicesOf(editor);
  const [address, setAddress] = useState<string | null>(null);
  const active = useEditorState({ editor, selector: ({ editor }) => MARKS.map(([name]) => editor.isActive(name)).concat(editor.isActive('link')) });

  if (address !== null) {
    return (
      <form
        className="dd-controls dd-doc-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          const chain = editor.chain().focus().extendMarkRange('link');
          if (address.trim()) chain.setLink({ href: address.trim() }).run();
          else chain.unsetLink().run();
          setAddress(null);
        }}
      >
        <Input variant="plain" autoFocus value={address} placeholder={message(services, 'source.address')} aria-label={message(services, 'source.address')} onChange={(event) => setAddress(event.target.value)} />
        <Pressable type="submit">{message(services, 'action.apply')}</Pressable>
        <Pressable onClick={() => setAddress(null)}>
          {message(services, 'action.cancel')}
        </Pressable>
      </form>
    );
  }
  return (
    <Toolbar className="dd-controls dd-doc-toolbar">
      <OptionSelect
        label={message(services, 'handle.turnInto')}
        value=""
        options={[{ value: '', label: message(services, 'handle.turnInto'), disabled: true }, ...items.filter((item) => item.turnInto).map((item) => ({ value: item.id, label: message(services, item.label) }))]}
        onChange={(id) => items.find((item) => item.id === id)?.run(editor)}
      />
      {MARKS.map(([name, icon], index) => (
        <Toolbar.Item key={name} render={<Pressable data-mark={name} title={message(services, `mark.${name}`)} aria-label={message(services, `mark.${name}`)} aria-pressed={active[index]} onClick={() => editor.chain().focus().toggleMark(name).run()} />}>
          {icon}
        </Toolbar.Item>
      ))}
      <Toolbar.Item render={<Pressable aria-pressed={active.at(-1)} onClick={() => setAddress(editor.getAttributes('link').href ?? '')} />}>
        {message(services, 'mark.link')}
      </Toolbar.Item>
      {items.filter((item) => item.onText).map((item) => (
        <Toolbar.Item key={item.id} render={<Pressable onClick={() => item.run(editor)} />}>
          {message(services, item.label)}
        </Toolbar.Item>
      ))}
    </Toolbar>
  );
}

/** 글자를 고르면 뜨는 메뉴. 블록 전환 항목과 다른 기능의 항목은 조립하는 곳에서 받는다 */
export const selectionMenu = (items: MenuItem[]) =>
  floatingPanel({
    name: 'selectionMenu',
    component: (props) => <SelectionMenuPanel {...props} items={items} />,
    anchor: ({ view, state: { selection } }) => {
      if (!(selection instanceof TextSelection) || selection.empty || selection.$from.parent.type.spec.code) return null;
      return posToDOMRect(view, selection.from, selection.to);
    },
  });
