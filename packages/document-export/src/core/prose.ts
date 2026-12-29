/** 내보낸 글의 모양. 화면의 글과 같은 크기 비율을 쓴다 */
export const PROSE = `
body { max-width: 720px; margin: 0 auto; padding: 32px 24px; color: #1f2328; font: 16px/1.7 "Pretendard", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; word-break: keep-all; overflow-wrap: anywhere; }
article + article { break-before: page; }
h1 { font-size: 2em; } h2 { font-size: 1.5em; } h3 { font-size: 1.25em; } h4, h5, h6 { font-size: 1em; }
h1, h2, h3, h4, h5, h6 { margin: 1.4em 0 .5em; line-height: 1.35; break-after: avoid; }
p { margin: 0 0 .8em; }
a { color: #0b57d0; }
img { max-width: 100%; height: auto; break-inside: avoid; }
table { width: 100%; margin: 0 0 1em; border-collapse: collapse; font-size: .92em; }
th, td { padding: 6px 10px; border: 1px solid #d0d7de; text-align: start; vertical-align: top; }
th { background: #f6f8fa; }
tr, blockquote, pre { break-inside: avoid; }
blockquote { margin: 0 0 1em; padding: .4em 1em; border-inline-start: 3px solid #d0d7de; color: #57606a; }
pre { padding: 12px 14px; border-radius: 6px; background: #f6f8fa; font-size: .88em; white-space: pre-wrap; }
code { font-family: Consolas, "D2Coding", monospace; }
mark { background: #fff3a3; }
hr { border: 0; border-top: 1px solid #d0d7de; }
nav { break-after: page; } nav ul { padding: 0; list-style: none; } nav a { color: inherit; text-decoration: none; } .l2 { padding-inline-start: 1.2em; } .l3 { padding-inline-start: 2.4em; }
.math { text-align: center; }
.missing { color: #8c959f; }
@media print { body { max-width: none; padding: 0; font-size: 11pt; } }`;
