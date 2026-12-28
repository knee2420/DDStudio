export type DocumentKind = 'text' | 'mixed';

interface Piece {
  /** 편집기에서 블록 몇 개가 되는지. 목록은 줄마다 하나다 */
  blocks: number;
  write: (i: number) => string;
}

const SENTENCE = '계약 기간은 2027년 2월까지이며, 서로 다른 뜻이 없으면 한 해씩 늘어납니다. ';
const PARAGRAPH: Piece = { blocks: 1, write: (i) => `${i}번째 문단입니다. ${SENTENCE.repeat(1 + (i % 3)).trimEnd()}` };

/** 자주 쓰는 것을 고루 섞는다 */
const MIXED: readonly Piece[] = [
  { blocks: 1, write: (i) => `## ${i}번 절` },
  PARAGRAPH,
  { blocks: 1, write: (i) => `**굵게**와 *기울임*, \`코드\`, [링크](https://example.com/${i})가 든 문단입니다.` },
  { blocks: 3, write: (i) => `- 첫째 ${i}\n- 둘째\n- 셋째` },
  PARAGRAPH,
  { blocks: 1, write: (i) => `:::callout {type="note"}\n\n알아 둘 것 ${i}\n\n:::` },
  { blocks: 1, write: (i) => `| 이름 | 값 |\n| --- | --- |\n| 가 ${i} | 1 |\n| 나 | 2 |` },
  PARAGRAPH,
  { blocks: 2, write: (i) => `- [ ] 할 일 ${i}\n- [x] 한 일` },
  { blocks: 1, write: (i) => `\`\`\`ts\nconst value${i} = ${i};\n\`\`\`` },
];

/** 블록 수가 꼭 맞는 Markdown. 같은 것을 넣으면 늘 같은 글이 나온다 */
export function makeDocument(kind: DocumentKind, blocks: number): string {
  const pieces: string[] = [];
  for (let i = 0, left = blocks; left > 0; i++) {
    const next = kind === 'text' ? PARAGRAPH : MIXED[i % MIXED.length]!;
    const piece = next.blocks <= left ? next : PARAGRAPH;
    pieces.push(piece.write(i));
    left -= piece.blocks;
  }
  return `${pieces.join('\n\n')}\n`;
}
