import type { TemplateInput } from '../contract/types';
import { namesIn } from './render';

export interface ExtractedTemplateDraft {
  title: string;
  description: string;
  filename: string;
  body: string;
  inputs: TemplateInput[];
}

const stripTemplateStamp = (text: string): string =>
  text
    .replace(/\r\n/g, '\n')
    .replace(/^---\n([\s\S]*?)\n---\n?/, (full, inner: string) => {
      const kept = inner
        .split('\n')
        .filter((line) => !/^template:\s*/.test(line))
        .join('\n')
        .trim();
      return kept ? `---\n${kept}\n---\n` : '';
    })
    .trimStart();

/** 기존 Markdown 문서를 재사용 가능한 틀 초안으로 역추출한다 */
export function extractTemplateDraft({ title, markdown }: { title: string; markdown: string }): ExtractedTemplateDraft {
  const cleanTitle = title.replace(/\.(md|outline)$/i, '').trim() || '새 틀';
  const body = stripTemplateStamp(markdown);
  const found = namesIn(body).filter((name) => name !== 'today');
  const inputIds = ['title', ...found.filter((name) => name !== 'title')];
  const inputs: TemplateInput[] = inputIds.map((id) => ({
    id,
    label: id === 'title' ? '문서 제목' : id,
    type: 'text',
    required: id === 'title',
    default: '',
    hint: '',
    options: [],
  }));
  return {
    title: cleanTitle,
    description: `${cleanTitle} 문서를 바탕으로 만든 틀`,
    filename: '{{title}}.md',
    body: body || '# {{title}}\n\n',
    inputs,
  };
}
