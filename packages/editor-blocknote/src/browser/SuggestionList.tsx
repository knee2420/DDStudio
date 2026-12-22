import { SuggestionMenuController, useComponentsContext, type SuggestionMenuProps } from '@blocknote/react';
import { Fragment, useCallback, type ReactNode } from 'react';
import type { SuggestionMenuOptions } from '@blocknote/core/extensions';
import type { DocumentEditor } from '../common/DocumentEditor';
import './suggestionList.css';

export interface SuggestionItem {
  key: string;
  label: string;
  detail?: string;
  icon?: ReactNode;
  /** 묶음 이름. 앞 항목과 다르면 제목으로 보인다 */
  group?: string;
  /** 고르면 부른다. 친 글자는 이미 지워져 있다 */
  select: (editor: DocumentEditor) => void;
}

interface SuggestionListProps {
  editor: DocumentEditor;
  /** 목록을 여는 글자 */
  trigger: string;
  /** 이만큼 써야 목록이 열린다 */
  minQueryLength?: number;
  shouldOpen?: SuggestionMenuOptions['shouldOpen'];
  /** 바뀌지 않는 함수를 넘긴다. 바뀌면 목록을 다시 읽는다 */
  items: (query: string, editor: DocumentEditor) => SuggestionItem[] | Promise<SuggestionItem[]>;
}

/** `[[`, `@`, `#`가 함께 쓰는 목록 (BlockNote의 suggestion menu). 화살표로 고르고 Enter로 넣는다 */
export function SuggestionList({ editor, trigger, minQueryLength, shouldOpen, items }: SuggestionListProps) {
  const getItems = useCallback(async (query: string) => items(query, editor), [items, editor]);
  return (
    <SuggestionMenuController
      triggerCharacter={trigger}
      minQueryLength={minQueryLength}
      shouldOpen={shouldOpen}
      getItems={getItems}
      suggestionMenuComponent={Menu}
      onItemClick={(item: SuggestionItem) => item.select(editor)}
    />
  );
}

/** 글자에 붙여 치면 열지 않는다. `그리고/또는` 같은 글을 지킨다 */
export const afterSpace: SuggestionMenuOptions['shouldOpen'] = ({ selection: { $from } }) => {
  const before = $from.nodeBefore;
  return !before?.isText || /\s$/.test(before.text!);
};

/** BlockNote의 목록과 모양이 같다. 이름이 같은 사람이나 제목이 있어도 되게 key로 가린다 */
function Menu({ items, selectedIndex, onItemClick }: SuggestionMenuProps<SuggestionItem>) {
  const { Root, Label, Item } = useComponentsContext()!.SuggestionMenu;
  if (items.length === 0) return null;
  return (
    <Root id="bn-suggestion-menu" className="bn-suggestion-menu">
      {items.map((item, index) => (
        <Fragment key={item.key}>
          {item.group && item.group !== items[index - 1]?.group && <Label className="bn-suggestion-menu-label">{item.group}</Label>}
          <Item
            id={`bn-suggestion-menu-item-${index}`}
            className="bn-suggestion-menu-item bn-suggestion-menu-item-small"
            isSelected={index === selectedIndex}
            onClick={() => onItemClick?.(item)}
            item={{ title: item.label, badge: item.detail, icon: item.icon ? <span className="dd-suggestion-icon">{item.icon}</span> : undefined }}
          />
        </Fragment>
      ))}
    </Root>
  );
}
