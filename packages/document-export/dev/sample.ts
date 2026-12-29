import type { ExportInput } from '../src/index';

const PIXEL = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (char) => char.charCodeAt(0));
export const MARKDOWN = `---
상태: 초안
---

# 관람객 조사

값은 ==비슷==하고 **굵은** 글과 [[조사|근거]], [wikilink target="회의록"], [tag name="여행"]이 있다. %%나만 봄%% ^here

- [x] 끝낸 일
  1. 딸린 일
- 남은 일

:::callout {type="tip" title="요령"}

천천히 본다.

:::

| 해 | 명 |
| --- | --- |
| 2025 | 12 |

![[그림.png|120]]

[위험](javascript:alert(1)) <script>alert(1)</script>

\`\`\`js
const a = '[[코드]]';
\`\`\`

## 끝

{++더한 ++}글{-- 뺀 글--}.
`;
export const sample = (markdown = MARKDOWN): ExportInput => ({
  title: '관람객 조사',
  author: '연구팀',
  language: 'ko',
  chapters: [{ title: '관람객 조사', markdown }, { title: '덧붙임', markdown: '# 덧붙임\n\n끝.\n' }],
  readAsset: async (target) => (target === '그림.png' ? { bytes: PIXEL, type: 'image/png', width: 1, height: 1 } : null),
});
