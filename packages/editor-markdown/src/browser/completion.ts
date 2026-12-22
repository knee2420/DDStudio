import { Extension, type Editor, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import { ReactRenderer } from '@tiptap/react';
import { Suggestion, type SuggestionOptions, type SuggestionProps } from '@tiptap/suggestion';
import { CompletionList, type CompletionEntry, type CompletionListHandle } from './CompletionList';

export interface CompletionItem extends CompletionEntry {
  /** 고르면 부른다. range는 여는 글자부터 커서까지다 */
  select: (editor: Editor, range: Range) => void;
}

interface CompletionOptions {
  name: string;
  /** 목록을 여는 글자 */
  char: string;
  /** 앞에 붙어도 되는 글자. null이면 무엇이든. 기본은 띄어쓰기 */
  allowedPrefixes?: string[] | null;
  /** 찾는 말에 띄어쓰기를 받는다 */
  allowSpaces?: boolean;
  /** 이만큼 써야 목록이 열린다 */
  minQueryLength?: number;
  items: (query: string, editor: Editor) => CompletionItem[] | Promise<CompletionItem[]>;
}

/** 글자를 치면 뜨는 목록. 결과가 없으면 닫힌 것처럼 보이고 친 글자는 그대로 남는다 */
export const completion = (options: CompletionOptions) =>
  Extension.create({
    name: options.name,
    addProseMirrorPlugins() {
      return [Suggestion({ editor: this.editor, ...completionOptions(options) })];
    },
  });

/** Tiptap의 Suggestion에 넣는 설정. 멘션처럼 스스로 목록을 여는 확장에 넘긴다 */
export const completionOptions = ({
  name,
  char,
  allowedPrefixes = [' '],
  allowSpaces = false,
  minQueryLength = 0,
  items,
}: CompletionOptions): Omit<SuggestionOptions<CompletionItem, CompletionItem>, 'editor'> => ({
  pluginKey: new PluginKey(name),
  char,
  allowedPrefixes,
  allowSpaces,
  minQueryLength,
  placement: 'bottom-start',
  items: ({ query, editor }) => items(query, editor),
  // 코드 안에서는 열지 않는다
  allow: ({ state, range }) => {
    const $from = state.doc.resolve(range.from);
    return !$from.parent.type.spec.code && !$from.marks().some((mark) => mark.type.spec.code);
  },
  command: ({ editor, range, props }) => props.select(editor, range),
  render: () => {
    let list: ReactRenderer<CompletionListHandle> | null = null;
    let unmount: (() => void) | null = null;
    const listProps = (props: SuggestionProps<CompletionItem, CompletionItem>) => ({
      entries: props.items,
      onSelect: (index: number) => props.command(props.items[index]),
    });
    return {
      onStart: (props) => {
        list = new ReactRenderer(CompletionList, { editor: props.editor, props: listProps(props), className: 'dd-popup' });
        unmount = props.mount(list.element as HTMLElement);
        list.element.toggleAttribute('hidden', props.items.length === 0);
      },
      onUpdate: (props) => {
        list?.updateProps(listProps(props));
        list?.element.toggleAttribute('hidden', props.items.length === 0);
      },
      onKeyDown: ({ event }) => list?.ref?.onKeyDown(event) ?? false,
      onExit: () => {
        unmount?.();
        list?.destroy();
        list = null;
      },
    };
  },
});
