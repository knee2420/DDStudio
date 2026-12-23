import { localEngine } from '@embedpdf/engine';
import { annotationPlugin } from '@embedpdf/react/annotation';
import { formPlugin } from '@embedpdf/react/form';
import { historyPlugin } from '@embedpdf/react/history';
import { interactionPlugin } from '@embedpdf/react/interaction';
import { linkPlugin } from '@embedpdf/react/link';
import { renderPlugin } from '@embedpdf/react/render';
import { selectionPlugin } from '@embedpdf/react/selection';
import { stagePlugin } from '@embedpdf/react/stage';
import { addFonts, type PdfFont } from './session/fonts';
import { DEFAULT_COLORS } from './session/marks';
import { sessionPlugin } from './session/plugin';

// 명령으로 만든 표시와 손으로 그린 표시가 같아 보이게 한다
const TOOLS = [
  { id: 'highlight' as const, defaults: { color: DEFAULT_COLORS.highlight } },
  { id: 'underline' as const, defaults: { color: DEFAULT_COLORS.underline } },
  { id: 'strikeout' as const, defaults: { color: DEFAULT_COLORS.strikeout } },
  { id: 'square' as const, defaults: { color: DEFAULT_COLORS.box, strokeWidth: 2 } },
  { id: 'circle' as const, defaults: { color: DEFAULT_COLORS.box, strokeWidth: 2 } },
  { id: 'ink' as const, defaults: { color: DEFAULT_COLORS.strikeout, strokeWidth: 2 } },
];

// 만들 때는 아무것도 하지 않고, 문서를 처음 열 때 워커가 뜬다. 창 하나가 엔진 하나를 함께 쓴다
export const engine = localEngine();
export const plugins = [
  stagePlugin(), interactionPlugin(), renderPlugin(), selectionPlugin(), historyPlugin(), annotationPlugin({ tools: TOOLS }), formPlugin(), linkPlugin(), sessionPlugin(),
];

export const addPdfFonts = (fonts: readonly PdfFont[]) => addFonts(engine.fonts, fonts);
