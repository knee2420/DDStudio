import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { SAMPLES } from '../dev/samples';
import { DOCUMENT_FORMATS, formatOf, parseDocument, ParseError } from '../src/index';

it.each(DOCUMENT_FORMATS)('%s: 이름으로 알아보고, 글과 제목을 읽는다', (format) => {
  const { name, bytes, expected } = SAMPLES[format];
  expect(formatOf(name)).toBe(format);
  const parsed = parseDocument(format, bytes);
  expect(parsed.parts.map(({ markdown }) => markdown)).toEqual(expected);
  if (format !== 'csv') expect(parsed).toMatchObject({ title: '전시 보고서', author: '연구팀' });
  expect(parseDocument(format, bytes)).toEqual(parsed);
});
it.each(DOCUMENT_FORMATS.filter((format) => format !== 'csv'))('%s: 깨진 파일과 암호가 걸린 파일을 까닭과 함께 알린다', (format) => {
  const codeOf = (bytes: Uint8Array) => {
    try {
      parseDocument(format, bytes);
    } catch (error) {
      return (error as ParseError).code;
    }
    return null;
  };
  expect(codeOf(strToU8('zip이 아님'))).toBe('broken');
  expect(codeOf(zipSync({ 'a.xml': strToU8('<a/>') }))).toBe('broken');
  expect(codeOf(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))).toBe('locked');
});
it('시트와 슬라이드의 이름을 알려 준다. 숨긴 시트는 뺀다', () => {
  expect(parseDocument('xlsx', SAMPLES.xlsx.bytes).parts.map(({ name }) => name)).toEqual(['해마다']);
  expect(parseDocument('pptx', SAMPLES.pptx.bytes).parts.map(({ name }) => name)).toEqual(['결과', null]);
});
it('EUC-KR로 저장한 표를 읽는다', () => {
  expect(parseDocument('csv', new Uint8Array([0xb0, 0xa1, 0x2c, 0xb3, 0xaa, 0x0a])).parts[0]!.markdown).toContain('| 가 | 나 |');
});
it('글자가 표기로 읽히지 않는다', () => {
  expect(parseDocument('csv', strToU8('*별*,[글](주소)\n')).parts[0]!.markdown).toContain('| \\*별\\* | \\[글\\](주소) |');
});
it('모르는 형식은 null이다', () => {
  expect([formatOf('a.hwp'), formatOf('a'), formatOf('A.DOCX')]).toEqual([null, null, 'docx']);
});
