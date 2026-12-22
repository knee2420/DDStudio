import type { ViewContribution } from '../../../browser/viewContribution';
import { selectedRange } from '../common/markerTarget';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { MarkerCard, openMarker, openMarkerState } from './MarkerCard';
import { decorateView, MarkerDecorations } from './MarkerDecorations';

/** 대상에 그리는 표시와, 화면에서 달고 고치고 떼는 카드 */
export const markerView: ViewContribution = {
  name: 'marker',
  extensions: [tiptapExtension(MarkerDecorations), openMarkerState],
  ui: MarkerCard,
  decorateView,
  menuItems: [
    {
      id: 'marker',
      group: 'action',
      label: 'marker.add',
      icon: '◎',
      keywords: ['marker', 'note', '표시', '설명'],
      onText: true,
      onBlock: true,
      run: (editor) => {
        const id = crypto.randomUUID();
        // 바로 달고, 설명은 카드에서 적는다
        if (editor.commands.addMarker({ id, at: selectedRange(editor.state.selection) })) openMarker(editor, id);
      },
    },
  ],
};
