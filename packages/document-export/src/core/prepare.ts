/** 그림 하나. 준비한 글에는 `![이름](asset:번호)`로 남는다 */
export interface Picture {
  target: string;
  width: number | null;
}
export interface Prepared {
  markdown: string;
  pictures: Picture[];
}

const IMAGE = /\.(?:png|jpe?g|gif|svg|webp|avif|bmp)$/i;
const decode = (text: string) => text.replace(/&(quot|#123|#125|#91|#93|#124|amp);/g, (_, name: string) => ({ quot: '"', '#123': '{', '#125': '}', '#91': '[', '#93': ']', '#124': '|', amp: '&' })[name]!);
const attributesOf = (source: string) => new Map([...source.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name!, decode(value!)]));
const linkText = (inner: string) => /\|(.+)$/.exec(inner)?.[1] ?? inner.replace(/^#\^?/, '').replace(/#\^?/g, ' › ');

/** 코드 울타리와 줄 안의 코드는 그대로 두고 나머지만 바꾼다 */
const outsideCode = (markdown: string, change: (text: string) => string) => markdown.split(/(^(?:> )*(?:`{3,}|~{3,})[\s\S]*?^(?:> )*(?:`{3,}|~{3,})[ \t]*$|`+[^`\n]+`+)/m).map((part, index) => (index % 2 === 1 ? part : change(part))).join('');

/** 우리 표기를 어디서나 읽는 Markdown으로 바꾼다. 코드 안의 글자는 건드리지 않는다 */
export function prepare(source: string): Prepared {
  const pictures: Picture[] = [];
  const picture = (target: string, name: string, width: number | null) => `![${name}](asset:${pictures.push({ target, width }) - 1})`;
  const inline = (text: string): string =>
    text
      .replace(/%%[^\n]*?%%/g, '')
      .replace(/\{\+\+[\s\S]*?\+\+\}/g, '')
      .replace(/\{--([\s\S]*?)--\}/g, '$1')
      .replace(/!\[\[([^[\]\n]+)\]\]/g, (_, inner: string) => {
        const [target = '', size = ''] = inner.split('|');
        return IMAGE.test(target) ? picture(target, target, Number(/^\d+/.exec(size)?.[0]) || null) : `「${linkText(target)}」`;
      })
      .replace(/!\[([^\]\n]*)\]\((?:<([^>\n]+)>|([^\s)]+))(?:\s+"[^"\n]*")?\)/g, (whole, name: string, angled?: string, plain?: string) => (/^https?:/.test(angled ?? plain ?? '') ? `[${name || '그림'}](${angled ?? plain})` : whole.includes('](asset:') ? whole : picture(decodeURI(angled ?? plain ?? ''), name, null)))
      .replace(/\[\[([^[\]\n]+)\]\]/g, (_, inner: string) => linkText(inner))
      .replace(/\[(wikilink|tag|date|@)\s([^\]\n]*="[^\]\n]*)\]/g, (_, kind: string, body: string) => {
        const found = attributesOf(body);
        if (kind === 'tag') return `#${found.get('name') ?? ''}`;
        if (kind === 'date') return [found.get('date'), found.get('time')].filter(Boolean).join(' ');
        if (kind === '@') return `@${found.get('label') ?? found.get('id') ?? ''}`;
        return found.get('label') ?? [found.get('target'), found.get('heading')].filter(Boolean).join(' › ');
      })
      .replace(/[ \t]\^[\w-]+$/gm, '');

  const lines = source.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '').replace(/^%%\n[\s\S]*?\n%%$/gm, '').split('\n');
  const made: string[] = [];
  /** 열린 상자. 콜아웃이면 안을 인용으로 적는다 */
  const boxes: boolean[] = [];
  let fence = '';
  for (const line of lines) {
    const quote = '> '.repeat(boxes.filter(Boolean).length);
    const write = (text: string) => made.push(`${quote}${text}`.trimEnd());
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence || mark) {
      if (!fence) fence = mark!;
      else if (mark?.startsWith(fence)) fence = '';
      write(line);
      continue;
    }
    const block = /^\s{0,3}:::([\w-]+)?(?:\s+\{([^}]*)\})?\s*(:::)?\s*$/.exec(line);
    if (!block) {
      write(line.split(/(`+[^`]*`+)/).map((part, index) => (index % 2 === 1 ? part : inline(part))).join(''));
      continue;
    }
    const [, name, attributes = '', alone] = block;
    const found = attributesOf(attributes);
    if (!name) boxes.pop();
    else if (alone) {
      const target = found.get('src') ?? found.get('url') ?? found.get('target') ?? '';
      if (name !== 'toc' && target) write(name === 'documentEmbed' && IMAGE.test(target) ? picture(target, target, null) : /^https?:/.test(target) ? `[${found.get('title') ?? target}](${target})` : `「${found.get('heading') ? `${target} › ${found.get('heading')}` : target}」`);
    } else {
      boxes.push(name === 'callout');
      const title = found.get('title');
      if (title) made.push(`${quote}${name === 'callout' ? '> ' : ''}**${title}**`, `${quote}${name === 'callout' ? '>' : ''}`.trimEnd());
    }
  }
  // `> [!note] 제목`
  const markdown = made.join('\n').replace(/^((?:>\s*)+)\[!([\w-]+)\][+-]?[ \t]*(.*)$/gm, (_, quote: string, type: string, title: string) => `${quote}**${title || type}**\n${quote.trimEnd()}`);
  // 각주는 차례대로 번호를 매겨 끝에 모은다
  const notes = new Map<string, string>();
  const order: string[] = [];
  const bodied = outsideCode(markdown, (text) => text.replace(/^\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n(?:[ \t]{2,}).+)*)\n?/gm, (_, id: string, note: string) => (notes.set(id, note.replace(/\n\s+/g, ' ')), '')));
  const numbered = outsideCode(bodied, (text) =>
    text.replace(/\[\^([^\]\s]+)\]/g, (whole, id: string) => {
      if (!notes.has(id)) return whole;
      if (!order.includes(id)) order.push(id);
      return `<sup>${order.indexOf(id) + 1}</sup>`;
    }),
  );
  const full = order.length > 0 ? `${numbered.trimEnd()}\n\n---\n\n${order.map((id, index) => `${index + 1}. ${notes.get(id)}`).join('\n')}\n` : numbered;
  // 상자를 풀면서 겹친 빈 줄을 줄인다
  const tidy = full.replace(/^((?:> ?)+)\n(?:\1\n)+/gm, '$1\n').replace(/\n(?:> ?)+(?=\n\n|\n$|$)/g, '').replace(/\n{3,}/g, '\n\n');
  return { markdown: `${tidy.trim()}\n`, pictures };
}
