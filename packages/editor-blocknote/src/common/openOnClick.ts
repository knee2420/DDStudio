import { createExtension } from '@blocknote/core';
import { Plugin } from '@tiptap/pm/state';
import type { DocumentEditor } from './DocumentEditor';
import type { EditorServices } from './services';

/** 문장 안의 것을 누르면 연다. find가 할 일을 돌려주지 않으면(앱이 기능을 넣지 않았으면) 아무것도 하지 않는다 */
export const openOnClick = (type: string, find: (services: EditorServices, props: Record<string, string>) => (() => void) | undefined) =>
  createExtension(({ editor }) => ({
    key: `${type}Click`,
    prosemirrorPlugins: [
      new Plugin({
        props: {
          handleClickOn: (_view, _pos, node, _nodePos, _event, direct) => {
            const open = direct && node.type.name === type ? find((editor as DocumentEditor).services, node.attrs) : undefined;
            open?.();
            return open !== undefined;
          },
        },
      }),
    ],
  }))();
