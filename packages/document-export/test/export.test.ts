import { strFromU8, unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { sample } from '../dev/sample';
import { toDocx, toEpub, toHtml, toPlainMarkdown } from '../src/index';

const OURS = /\[\[|:::|\[wikilink|\[tag|%%|\^here|상태: 초안|\{\+\+|\{--|\[@/;

it('HTML: 우리 표기를 풀고, 그림을 담고, 위험한 것을 뺀다', async () => {
  const html = await toHtml(sample(), { contents: true });
  expect(html.replace(/<pre>[\s\S]*?<\/pre>/g, '')).not.toMatch(OURS);
  expect(html).toContain("const a = &#39;[[코드]]&#39;;");
  expect(html).toContain('<mark>비슷</mark>');
  expect(html).toContain('근거, 회의록, #여행');
  expect(html).toMatch(/<img src="data:image\/png;base64,[^"]+" alt="그림.png" width="120"/);
  expect(html).toMatch(/<blockquote>\s*<p><strong>요령<\/strong><\/p>\s*<p>천천히 본다.<\/p>/);
  expect(html).not.toMatch(/<script|javascript:|alert\(1\)<\/script/);
  expect(html).toContain('<li class="l1"><a href="#c1-h1">관람객 조사</a></li>');
  expect(html).toContain('글 뺀 글.');
});
it('docx: 제목, 목록, 표, 그림, 링크가 들어 있다', async () => {
  const files = unzipSync(await toDocx(sample('# 제목\n\n**굵게** ==칠==\n\n1. 하나\n2. 둘\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n![[그림.png]]\n\n[글](https://a.com) A & B\n')));
  const body = strFromU8(files['word/document.xml']!);
  expect(body).toMatch(/w:pStyle w:val="Heading1"/);
  expect(body).toContain('<w:numPr>');
  expect(body).toContain('<w:tbl>');
  expect(body).toContain('w:highlight w:val="yellow"');
  expect(body).toContain('A &amp; B');
  expect(Object.keys(files).some((name) => name.startsWith('word/media/'))).toBe(true);
  expect(strFromU8(files['word/_rels/document.xml.rels']!)).toContain('https://a.com');
});
it('EPUB: mimetype이 맨 앞이고, 문서마다 한 장이다', async () => {
  const bytes = await toEpub(sample(), { modified: new Date('2026-12-29T00:00:00Z') });
  expect(strFromU8(bytes.subarray(30, 58))).toBe('mimetypeapplication/epub+zip');
  const files = unzipSync(bytes);
  expect(strFromU8(files['OEBPS/book.opf']!)).toMatch(/<itemref idref="c1"\/><itemref idref="c2"\/>/);
  expect(strFromU8(files['OEBPS/nav.xhtml']!)).toContain('<a href="chapter1.xhtml#h2">끝</a>');
  expect(files['OEBPS/images/1-1.png']).toBeDefined();
  expect(await toEpub(sample(), { modified: new Date('2026-12-29T00:00:00Z') })).toEqual(bytes);
});
it('Markdown: 어디서나 읽는 표기만 남는다', async () => {
  const text = await toPlainMarkdown(sample());
  expect(text.replace(/```[\s\S]*?```/g, '')).not.toMatch(OURS);
  expect(text).toContain('![그림.png](<그림.png>)');
  expect(text).toContain('> **요령**\n>\n> 천천히 본다.');
});
it('각주를 번호로 바꿔 끝에 모으고, 수식을 그린다', async () => {
  const text = '하나[^b] 둘[^a] 다시[^b] `[^a]`\n\n[^a]: 가 주석\n[^b]: 나 주석\n\n$x_1$ 과 $5\n\n$$\na^2\n$$\n';
  const html = await toHtml({ ...sample(text), renderMath: (tex, isBlock) => `<math>${isBlock ? 'B' : 'I'}${tex}</math>` });
  expect(html).toContain('하나<sup>1</sup> 둘<sup>2</sup> 다시<sup>1</sup> <code>[^a]</code>');
  expect(html).toMatch(/<ol>\s*<li>나 주석<\/li>\s*<li>가 주석<\/li>/);
  expect(html).toContain('<math>Ix_1</math> 과 $5');
  expect(html).toContain('<p class="math"><math>Ba^2</math></p>');
  expect(strFromU8(unzipSync(await toDocx(sample(text)))['word/document.xml']!)).toContain('w:vertAlign w:val="superscript"');
});
it('없는 그림은 이름만 남는다', async () => {
  expect(await toHtml(sample('![[없음.png]]\n'))).toContain('<span class="missing">없음.png</span>');
});
