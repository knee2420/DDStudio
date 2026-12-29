import { z } from 'zod';
import { defineSetting, type Setting } from '../../../../platform/settings/common/settings';

/** 글자, 간격, 폭. 값 하나가 편집기의 CSS 변수 하나를 바꾼다 */
export interface LookAmount {
  setting: Setting<number>;
  /** 바꿀 CSS 변수. 처음 값은 편집기의 tokens.css에도 있다 */
  variable: string;
  toCss: (value: number) => string;
  section: string;
  /** 묶음 안에서 골라 보는 것 (제목1, 제목2 …) */
  tab?: string;
  detail: string;
  range: { min: number; max: number; step: number; unit: string };
}
export interface LookFont {
  setting: Setting<string>;
  variable: string;
  detail: string;
  /** 고른 글꼴에 없는 글자를 그릴 글꼴 */
  fallback: string;
}

const px = (value: number) => `${value}px`;
const ratio = (value: number) => String(value / 100);
const em = (value: number) => `${value}em`;
const percentEm = (value: number) => em(value / 100);

function amount(key: string, title: string, initial: number, range: LookAmount['range'], rest: Pick<LookAmount, 'variable' | 'toCss' | 'section' | 'tab' | 'detail'>): LookAmount {
  return { setting: defineSetting({ key: `blockEditor.${key}`, title, schema: z.number().min(range.min).max(range.max), initial }), range, ...rest };
}
const font = (key: string, title: string, rest: Omit<LookFont, 'setting'>): LookFont => ({
  setting: defineSetting({ key: `blockEditor.${key}`, title, schema: z.string().max(200), initial: '' }),
  ...rest,
});

const TEXT = '글자';
const SPACE = '간격과 폭';
export const HEADINGS = '제목';
export const headingTab = (level: number): string => `제목${level}`;

/** 제목 한 단계의 값들. 처음 크기만 단계마다 다르다 */
const headingAmounts = (level: number, size: number): LookAmount[] => {
  const one = (key: string, title: string, initial: number, range: LookAmount['range'], css: string, toCss: LookAmount['toCss'], detail: string) =>
    amount(`heading${level}.${key}`, title, initial, range, { variable: `--dd-h${level}-${css}`, toCss, section: HEADINGS, tab: headingTab(level), detail });
  return [
    one('size', '제목 크기', size, { min: 0.5, max: 5, step: 0.1, unit: '배' }, 'size', em, '본문 글자 크기의 몇 배인지. 본문을 키우면 함께 커집니다'),
    one('weight', '제목 굵기', 700, { min: 100, max: 900, step: 100, unit: '' }, 'weight', String, '400이 보통, 700이 굵게입니다. 글꼴에 그 굵기가 있어야 달라집니다'),
    one('letterSpacing', '제목 자간', 0, { min: -10, max: 30, step: 1, unit: '%' }, 'letter-spacing', percentEm, '제목의 글자 사이 간격. 큰 제목은 조금 줄이면 단단해 보입니다'),
    one('lineHeight', '제목 줄 간격', 1.5, { min: 1, max: 3, step: 0.1, unit: '배' }, 'line-height', String, '제목이 두 줄을 넘을 때 줄과 줄 사이'),
    one('gap', '제목 위 간격', 18, { min: 0, max: 80, step: 2, unit: 'px' }, 'gap', px, '앞의 글과 제목 사이'),
  ];
};
export const LOOK_FONTS: readonly LookFont[] = [
  font('textFont', '본문 글꼴', { variable: '--dd-text-font', fallback: 'var(--dd-ui-font)', detail: '블록 에디터의 글에 씁니다. 메뉴와 버튼은 그대로입니다' }),
  font('codeFont', '코드 글꼴', { variable: '--dd-text-code-font', fallback: 'var(--dd-ui-font), monospace', detail: '코드 블록과 문장 안의 코드에 씁니다' }),
];
/** 하나를 더하려면 여기에 한 줄을 적는다. 설정 화면과 적용은 이 표를 따른다 */
export const LOOK_AMOUNTS: readonly LookAmount[] = [
  amount('textSize', '글자 크기', 16, { min: 10, max: 32, step: 1, unit: 'px' }, { variable: '--dd-text-size', toCss: px, section: TEXT, detail: '본문의 크기. 제목과 코드도 이 크기를 따라 함께 바뀝니다' }),
  amount('letterSpacing', '자간', 0, { min: -10, max: 30, step: 1, unit: '%' }, { variable: '--dd-letter-spacing', toCss: percentEm, section: TEXT, detail: '본문의 글자 사이 간격. 글자 크기에 대한 비율이고, 줄이면 촘촘해집니다' }),
  amount('codeScale', '코드 크기', 100, { min: 70, max: 130, step: 5, unit: '%' }, { variable: '--dd-code-scale', toCss: ratio, section: TEXT, detail: '본문 크기에 대한 비율' }),
  ...[3, 2, 1.3, 1, 0.9, 0.8].flatMap((size, index) => headingAmounts(index + 1, size)),
  amount('lineHeight', '줄 간격', 1.5, { min: 1, max: 3, step: 0.1, unit: '배' }, { variable: '--dd-line-height', toCss: String, section: SPACE, detail: '본문의 줄과 줄 사이. 제목의 줄 간격은 「제목」에서 정합니다' }),
  amount('blockGap', '블록 사이 간격', 2, { min: 0, max: 32, step: 1, unit: 'px' }, { variable: '--dd-block-gap', toCss: px, section: SPACE, detail: '문단, 목록, 제목 같은 블록과 블록 사이' }),
  amount('pageWidth', '글 폭', 820, { min: 480, max: 1600, step: 20, unit: 'px' }, { variable: '--app-page-width', toCss: px, section: SPACE, detail: '글이 놓이는 폭. 「화면」의 「읽기 좋은 줄 길이」를 켰을 때 따릅니다' }),
];

/** CSS에 적을 글꼴 이름. 이름 안의 따옴표나 줄바꿈이 규칙을 깨지 않게 한다 */
export const fontToCss = (name: string, fallback: string): string => `"${name.replace(/["\\\n\r]/g, '')}", ${fallback}`;
