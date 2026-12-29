import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { SAMPLES } from '../dev/samples';
import { convertDocument, createParserRegistry, DOCUMENT_FORMATS, formatOf, parseDocument, ParseError, placeImages, parserRegistry } from '../src/index';
import { PARSED_FORMATS } from '../src/formats';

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

it('동적 레지스트리와 비(非)Docs 포맷(odt, html, json, ipynb, srt/vtt)을 지원한다', () => {
  expect(parserRegistry.list('web').map((spec) => spec.id)).toContain('html');
  expect(parserRegistry.list('subtitle').map((spec) => spec.id)).toContain('subtitle');

  const html = parseDocument('html', strToU8('<html><head><title>안내</title></head><body><h1>제목</h1><p><strong>굵게</strong>와 <a href="https://example.com">링크</a></p></body></html>'));
  expect(html.title).toBe('안내');
  expect(html.parts[0]!.markdown).toContain('# 제목');
  expect(html.parts[0]!.markdown).toContain('[링크](https://example.com)');

  const jsonTable = parseDocument('json', strToU8(JSON.stringify([{ 이름: '철수', 점수: 90 }, { 이름: '영희', 점수: 95 }])));
  expect(jsonTable.parts[0]!.markdown).toContain('| 이름 | 점수 |');

  const nb = parseDocument('ipynb', strToU8(JSON.stringify({ metadata: { language_info: { name: 'python' } }, cells: [{ cell_type: 'markdown', source: ['# 실험'] }, { cell_type: 'code', source: 'print(1)' }] })));
  expect(nb.parts[0]!.markdown).toContain('```python\nprint(1)\n```');

  const vtt = parseDocument('subtitle', strToU8('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n안녕하세요\n'));
  expect(vtt.parts[0]!.markdown).toBe('- **00:00:01.000** 안녕하세요');

  const odt = zipSync({
    'content.xml': strToU8('<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:h text:outline-level="1">오픈문서</text:h><text:p>본문</text:p></office:text></office:body></office:document-content>'),
  });
  expect(parseDocument('odt', odt).parts[0]!.markdown).toBe('# 오픈문서\n\n본문');

  const custom = createParserRegistry();
  custom.register({ id: 'log', category: 'data', extensions: ['log'], capabilities: ['read'], parse: (bytes) => ({ title: null, author: null, parts: [{ name: null, markdown: new TextDecoder().decode(bytes) }] }) });
  expect(custom.forName('app.LOG')?.id).toBe('log');
});

const convertHtml = (html: string) => parseDocument('html', strToU8(html)).parts[0]!.markdown;
it.each([
  ['닫지 않은 <br>', '<p>하나<br>둘</p><p>셋</p>', '하나\\\n둘\n\n셋'],
  ['머리의 <meta>와 <link>', '<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="x" href="y"><title>제목</title></head><body><p>하나<br>둘</p><p>셋</p></body></html>', '하나\\\n둘\n\n셋'],
  ['닫지 않은 <p>와 <li>', '<p>하나<p>둘<ul><li>셋<li>넷<ul><li>다섯</ul><li>여섯</ul>끝', '하나\n\n둘\n\n- 셋\n- 넷\n   - 다섯\n- 여섯\n\n끝'],
  ['닫지 않은 표의 칸', '<table><tr><th>해<th>명<tr><td>2025<td>10<br>20</table><p>뒤</p>', '| 해 | 명 |\n| --- | --- |\n| 2025 | 10<br>20 |\n\n뒤'],
  ['따옴표 없는 속성과 그림', '<p><img src=점.png alt=점 width=10>뒤</p>', '![점](점.png)뒤'],
  ['여는 태그가 없는 닫는 태그', '<p>하나</span></div>둘</p><p>셋</p>', '하나둘\n\n셋'],
  ['이름과 번호로 적은 글자', '<p>&copy; &hellip; &#8212; &nbsp;끝 &모름;</p>', '© … — 끝 &모름;'],
  ['글자로 쓴 부등호와 스크립트', '<p>1 < 2</p><script>if (a < b) { "<p>" }</script><p>끝</p>', '1 \\< 2\n\n끝'],
  ['속성 안의 >', '<p title="a > b">글</p>', '글'],
  ['안에 울타리가 든 코드', '<pre><code class="language-md">```\n코드\n```</code></pre>', '````md\n```\n코드\n```\n````'],
  ['문단을 감싼 링크', '<a href="https://a.b"><div>하나</div><div>둘</div></a>', '하나\n\n둘'],
])('html: %s', (_, html, expected) => {
  expect(convertHtml(html)).toBe(expected);
});
it('html: 스크립트 주소는 링크로 만들지 않는다', () => {
  expect(convertHtml('<p><a href="JavaScript:alert(1)">글</a></p>')).toBe('글');
});
it('코드 안에 울타리가 있으면 더 긴 울타리로 감싼다', () => {
  const nb = parseDocument('ipynb', strToU8(JSON.stringify({ metadata: { language_info: { name: 'python' } }, cells: [{ cell_type: 'code', source: 'a = """\n```\n"""' }] })));
  expect(nb.parts[0]!.markdown).toContain('````python\na = """\n```\n"""\n````');
});

const pixel = new Uint8Array([1, 2, 3, 4]);
const xml = (files: Record<string, string | Uint8Array>) => zipSync(Object.fromEntries(Object.entries(files).map(([name, body]) => [name, typeof body === 'string' ? strToU8(body) : body])));
const rel = (id: string, target: string) => `<Relationships><Relationship Id="${id}" Target="${target}"/></Relationships>`;
const WITH_PICTURE: Record<string, Uint8Array> = {
  'a.docx': xml({
    'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>앞</w:t></w:r></w:p><w:p><w:r><mc:AlternateContent><mc:Choice><w:drawing><wp:docPr descr="점 [하나]"/><a:blip r:embed="r1"/></w:drawing></mc:Choice><mc:Fallback><w:pict><v:imagedata r:id="r1"/></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p><w:p><w:r><w:t>뒤</w:t></w:r></w:p></w:body></w:document>',
    'word/_rels/document.xml.rels': rel('r1', 'media/점.png'),
    'word/media/점.png': pixel,
    'word/media/안 쓴 그림.png': pixel,
  }),
  'a.pptx': xml({
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="r1"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': rel('r1', 'slides/slide1.xml'),
    'ppt/slides/slide1.xml': '<p:sld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>앞</a:t></a:r></a:p></p:txBody></p:sp><p:pic><p:nvPicPr><p:cNvPr descr="점 [하나]"/></p:nvPicPr><p:blipFill><a:blip r:embed="r2"/></p:blipFill></p:pic><p:sp><p:txBody><a:p><a:r><a:t>뒤</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:sld>',
    'ppt/slides/_rels/slide1.xml.rels': rel('r2', '../media/점.png'),
    'ppt/media/점.png': pixel,
  }),
  'a.hwpx': xml({
    'Contents/content.hpf': '<opf:package><opf:manifest><opf:item id="image1" href="BinData/점.png"/></opf:manifest></opf:package>',
    'Contents/section0.xml': '<hs:sec><hp:p><hp:run><hp:t>앞</hp:t></hp:run></hp:p><hp:p><hp:run><hp:pic><hc:img binaryItemIDRef="image1"/></hp:pic></hp:run></hp:p><hp:p><hp:run><hp:t>뒤</hp:t></hp:run></hp:p></hs:sec>',
    'BinData/점.png': pixel,
  }),
  'a.epub': xml({
    'META-INF/container.xml': '<container><rootfile full-path="OPS/book.opf"/></container>',
    'OPS/book.opf': '<package><manifest><item id="a" href="text/a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>',
    'OPS/text/a.xhtml': '<html><body><p>앞</p><p><img src="../점.png" alt="점 [하나]"/></p><p>뒤</p></body></html>',
    'OPS/점.png': pixel,
  }),
  'a.odt': xml({
    'content.xml': '<office:document-content><office:body><office:text><text:p>앞</text:p><text:p><draw:frame><draw:image xlink:href="Pictures/점.png"/></draw:frame></text:p><text:p>뒤</text:p></office:text></office:body></office:document-content>',
    'Pictures/점.png': pixel,
  }),
};
it.each(Object.keys(WITH_PICTURE))('%s: 그림이 있던 자리에 놓이고, 쓰지 않은 그림은 꺼내지 않는다', (name) => {
  const made = convertDocument(WITH_PICTURE[name]!, { name });
  expect(made.images).toEqual([{ id: 0, name: '점.png', mimeType: 'image/png', bytes: pixel }]);
  expect(placeImages(made.markdown, new Map([[0, '첨부 1/점.png']]))).toMatch(/^# a\n\n(?:- )?앞\n\n!\[(?:점 \\\[하나\\\])?\]\(<첨부 1\/점\.png>\)\n\n(?:- )?뒤\n$/);
});
it.each(Object.keys(WITH_PICTURE))('%s: 읽기만 할 때는 그림 자리를 남기지 않는다', (name) => {
  expect(parseDocument(name.slice(2), WITH_PICTURE[name]!).parts.map(({ markdown }) => markdown).join('')).not.toContain('![');
});
it('화면에 보일 수 없는 그림은 자리를 비운다', () => {
  const docx = xml({ 'word/document.xml': '<w:document><w:body><w:p><w:r><w:drawing><a:blip r:embed="r1"/></w:drawing><w:t>글</w:t></w:r></w:p></w:body></w:document>', 'word/_rels/document.xml.rels': rel('r1', 'media/a.emf'), 'word/media/a.emf': pixel });
  const made = convertDocument(docx, { name: '안내.docx' });
  expect(made.images).toEqual([]);
  expect(placeImages(made.markdown, new Map())).toBe('# 안내\n\n글\n');
});
it('형식의 목록에 읽는 코드가 모두 이어져 있고, 확장자가 겹치지 않는다', () => {
  expect(parserRegistry.list().map(({ id }) => id)).toEqual(PARSED_FORMATS.map(({ id }) => id));
  const extensions = PARSED_FORMATS.flatMap((format) => [...format.extensions]);
  expect(new Set(extensions).size).toBe(extensions.length);
});
