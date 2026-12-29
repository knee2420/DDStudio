import { strToU8, zipSync } from 'fflate';
import type { DocumentFormat } from '../src/index';

const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
const rels = (items: Record<string, string>) => `<Relationships>${Object.entries(items).map(([id, target]) => `<Relationship Id="${id}" Target="${target}"${target.startsWith('http') ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const core = '<cp:coreProperties><dc:title>전시 보고서</dc:title><dc:creator>연구팀</dc:creator></cp:coreProperties>';
const p = (text: string, properties = '') => `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}<w:r><w:t>${text}</w:t></w:r></w:p>`;

/** 형식마다 작은 표본 하나. 시험과 스토리북이 함께 쓴다 */
export const SAMPLES: Record<DocumentFormat, { name: string; bytes: Uint8Array; expected: string[] }> = {
  docx: {
    name: '보고서.docx',
    bytes: zip({
      'docProps/core.xml': core,
      'word/styles.xml': '<w:styles><w:style w:styleId="1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="mine"><w:name w:val="내 제목"/><w:basedOn w:val="1"/></w:style></w:styles>',
      'word/numbering.xml': '<w:numbering><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>',
      'word/_rels/document.xml.rels': rels({ r1: 'https://example.com/a' }),
      'word/document.xml': `<w:document><w:body>${p('배경', '<w:pStyle w:val="1"/>')}<w:p><w:r><w:t xml:space="preserve">관람객이 </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>12% 늘었다</w:t></w:r><w:del><w:r><w:delText>지운 글</w:delText><w:t>지운 글</w:t></w:r></w:del><w:r><w:t>. </w:t></w:r><w:hyperlink r:id="r1"><w:r><w:t>출처</w:t></w:r></w:hyperlink></w:p>${p('첫째', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>')}${p('둘째', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>')}${p('덧붙임', '<w:pStyle w:val="mine"/>')}<w:tbl><w:tr><w:tc>${p('해')}</w:tc><w:tc>${p('명')}</w:tc></w:tr><w:tr><w:tc>${p('2025')}</w:tc><w:tc>${p('a|b')}</w:tc></w:tr></w:tbl></w:body></w:document>`,
    }),
    expected: ['# 배경\n\n관람객이 **12% 늘었다**. [출처](https://example.com/a)\n\n1. 첫째\n1. 둘째\n\n# 덧붙임\n\n| 해 | 명 |\n| --- | --- |\n| 2025 | a\\|b |'],
  },
  xlsx: {
    name: '관람객.xlsx',
    bytes: zip({
      'docProps/core.xml': core,
      'xl/workbook.xml': '<workbook><sheets><sheet name="해마다" r:id="r1"/><sheet name="숨김" state="hidden" r:id="r2"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': rels({ r1: 'worksheets/sheet1.xml', r2: 'worksheets/sheet2.xml' }),
      'xl/sharedStrings.xml': '<sst><si><t>날짜</t></si><si><r><t>관람</t></r><r><t>객</t></r></si></sst>',
      'xl/styles.xml': '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2" s="1"><v>46023</v></c><c r="C2"><v>0.30000000000000004</v></c></row></sheetData></worksheet>',
      'xl/worksheets/sheet2.xml': '<worksheet><sheetData/></worksheet>',
    }),
    expected: ['| 날짜 |  | 관람객 |\n| --- | --- | --- |\n| 2026-01-01 |  | 0.3 |'],
  },
  pptx: {
    name: '발표.pptx',
    bytes: zip({
      'docProps/core.xml': core,
      'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="257" r:id="r2"/><p:sldId id="256" r:id="r1"/></p:sldIdLst></p:presentation>',
      'ppt/_rels/presentation.xml.rels': rels({ r1: 'slides/slide1.xml', r2: 'slides/slide2.xml' }),
      'ppt/slides/slide2.xml': '<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>결과</a:t></a:r></a:p></p:txBody></p:sp><p:grpSp><p:sp><p:txBody><a:p><a:r><a:t>늘었다</a:t></a:r></a:p><a:p><a:pPr lvl="1"/><a:r><a:t>주말에</a:t></a:r></a:p></p:txBody></p:sp></p:grpSp></p:spTree></p:cSld></p:sld>',
      'ppt/slides/_rels/slide2.xml.rels': rels({ r1: '../notesSlides/notesSlide1.xml' }),
      'ppt/notesSlides/notesSlide1.xml': '<p:notes><p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>천천히 말하기</a:t></a:r></a:p></p:txBody></p:sp></p:notes>',
      'ppt/slides/slide1.xml': '<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>끝</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    }),
    expected: ['# 결과\n\n- 늘었다\n  - 주말에\n\n> **발표자 메모**\n>\n> 천천히 말하기', '끝'],
  },
  csv: { name: '표.csv', bytes: strToU8('이름;말\r\n"김;이";"안녕\n""또"""\r\n'), expected: ['| 이름 | 말 |\n| --- | --- |\n| 김;이 | 안녕<br>"또" |'] },
  hwpx: {
    name: '공문.hwpx',
    bytes: zip({
      'Contents/content.hpf': '<opf:package><opf:metadata><opf:title>전시 보고서</opf:title><opf:meta name="creator">연구팀</opf:meta></opf:metadata></opf:package>',
      'Contents/section0.xml': '<hs:sec><hp:p><hp:run><hp:t>안내 말씀</hp:t></hp:run></hp:p><hp:p><hp:run><hp:tbl><hp:tr><hp:tc><hp:subList><hp:p><hp:run><hp:t>날</hp:t></hp:run></hp:p></hp:subList></hp:tc><hp:tc><hp:subList><hp:p><hp:run><hp:t>곳</hp:t></hp:run></hp:p></hp:subList></hp:tc></hp:tr></hp:tbl></hp:run></hp:p></hs:sec>',
    }),
    expected: ['안내 말씀\n\n| 날 | 곳 |\n| --- | --- |'],
  },
  epub: {
    name: '책.epub',
    bytes: zip({
      mimetype: 'application/epub+zip',
      'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
      'OEBPS/book.opf': '<package><metadata><dc:title>전시 보고서</dc:title><dc:creator>연구팀</dc:creator></metadata><manifest><item id="a" href="a.xhtml"/><item id="b" href="text/b.xhtml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
      'OEBPS/text/b.xhtml': '<html><head><title>x</title></head><body><section><h1>첫 장</h1><p>글 <em>하나</em>\n  &amp; 둘</p><ul><li>가<ul><li>나</li></ul></li></ul></section></body></html>',
      'OEBPS/a.xhtml': '<html><body><h2>끝 장</h2><blockquote><p>옮긴 말</p></blockquote></body></html>',
    }),
    expected: ['# 첫 장\n\n글 *하나* & 둘\n\n- 가\n   - 나', '## 끝 장\n\n> 옮긴 말'],
  },
};

export const PICTURE = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (letter) => letter.charCodeAt(0));
/** 글 사이에 그림이 하나 든 워드 파일 */
export const DOCX_WITH_PICTURE = zipSync({
  'word/document.xml': strToU8(`<w:document><w:body>${p('앞 문단')}<w:p><w:r><w:drawing><a:blip r:embed="r1"/></w:drawing></w:r></w:p>${p('뒤 문단')}</w:body></w:document>`),
  'word/_rels/document.xml.rels': strToU8(rels({ r1: 'media/점 하나.png' })),
  'word/media/점 하나.png': PICTURE,
});
