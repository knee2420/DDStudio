import { readKits } from 'template-engine';
import { expect, it } from 'vitest';
import { templateExtra } from '../../src/workbench/contrib/templates/common/templateExtra';
import { KitInfo } from '../../src/workbench/contrib/templates/common/templates';

const files = import.meta.glob<string>('../../../../templates/*/**/*.{json,md}', { query: '?raw', import: 'default', eager: true });

it('넣어 둔 틀이 모두 읽히고, 지침까지 화면에 보낼 모양에 맞는다', () => {
  const { kits, problems } = readKits(Object.fromEntries(Object.entries(files).map(([path, text]) => [path.replace('../../../../templates/', ''), text.replace(/\r\n/g, '\n')])), { extra: templateExtra('builtin') });
  expect(problems).toEqual([]);
  expect(kits.length).toBeGreaterThan(0);
  for (const kit of kits) expect(KitInfo.parse(kit)).toEqual(kit);
  for (const template of kits.flatMap(({ templates }) => templates)) expect(template).toMatchObject({ source: 'builtin', guide: expect.stringMatching(/./) });
});
