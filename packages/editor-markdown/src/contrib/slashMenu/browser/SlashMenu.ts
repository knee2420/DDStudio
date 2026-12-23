import { completion, type CompletionItem } from '../../../browser/completion';
import type { MenuItem } from '../../../common/menuItem';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';

const GROUPS = ['text', 'list', 'media', 'layout', 'inline', 'action'] as const;
const RECENT = 3;

/** `/`를 치면 뜨는 블록 목록. 항목은 조립하는 곳(editor.all.browser.ts)에서 받는다 */
export function slashMenu(items: MenuItem[]) {
  // 최근에 쓴 블록. 편집기가 떠 있는 동안만 기억한다
  let recent: MenuItem[] = [];
  const ordered = GROUPS.flatMap((group) => items.filter((item) => item.group === group));

  return completion({
    name: 'slashMenu',
    char: '/',
    allowSpaces: true,
    items: (query, editor) => {
      if (query.startsWith(' ')) return [];
      const services = servicesOf(editor);
      const words = query.trim().toLowerCase();
      const entry = (item: MenuItem, group: string): CompletionItem => ({
        key: `${group}:${item.id}`,
        label: message(services, item.label),
        icon: item.icon,
        group,
        select: (editor, range) => {
          if (item.group !== 'action') recent = [item, ...recent.filter((other) => other !== item)].slice(0, RECENT);
          // 글 뒤에서 고르면 그 글은 두고 아래에 새 블록을 만든다
          const below = item.turnInto && range.from > editor.state.doc.resolve(range.from).start();
          const chain = editor.chain().focus().deleteRange(range);
          (below ? chain.insertBlockBelow() : chain).run();
          item.run(editor);
        },
      });
      const names = (item: MenuItem) => [message(services, item.label), message({ language: 'en' }, item.label), ...item.keywords];
      const found = ordered.filter((item) => names(item).some((name) => name.toLowerCase().includes(words)));
      // `/표`에서 도표보다 표가 먼저 나오게, 이름이 똑같은 것을 앞에 둔다
      const exact = (item: MenuItem) => names(item).slice(0, 2).some((name) => name.toLowerCase() === words);
      found.sort((one, other) => Number(exact(other)) - Number(exact(one)));
      return [
        ...(words ? [] : recent.map((item) => entry(item, message(services, 'group.recent')))),
        ...found.map((item) => entry(item, message(services, `group.${item.group}`))),
      ];
    },
  });
}
