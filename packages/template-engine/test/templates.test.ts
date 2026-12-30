import { expect, it } from 'vitest';
import { checkValues, createDocuments, defaultValues, extractTemplateDraft, findTemplate, isOutdated, mergeKits, readKits, templateOf, validateTemplate } from '../src/index';
import { guided } from '../dev/guidedTemplates';

const FILES = {
  'my/kit.json': '{"title":"내 틀"}',
  'my/note/template.json': JSON.stringify({ title: '메모', version: 2, inputs: [{ id: 'title', label: '제목', required: true }, { id: 'kind', label: '갈래', type: 'choice', options: ['가', '나'] }, { id: 'day', label: '날', type: 'date' }], files: [{ from: 'files/a.md', to: '{{title}}.md' }, { from: 'files/b.md', to: '덧/{{title}}.md', when: 'kind' }], guide: 'guide/a.md' }),
  'my/note/files/a.md': '# {{title}}\n\n{{#kind}}\n갈래: {{kind}}\n{{/kind}}\n{{^kind}}\n없음\n{{/kind}}\n{{today}}\n',
  'my/note/files/b.md': '---\n상태: 새것\n---\n{{kind}}\n',
  'my/note/guide/a.md': '짧게 쓴다.',
};
const today = '2026-12-29';
const { kits } = readKits(FILES, { extra: guided });
const note = findTemplate(kits, 'my/note')!;

it('입력값으로 파일을 만든다. 값이 있을 때만 나오는 구역과 파일이 있다', () => {
  expect(createDocuments(note, { title: '첫 글' }, { today })).toEqual([{ path: '첫 글.md', text: '---\ntemplate: my/note@2\n---\n\n# 첫 글\n\n없음\n2026-12-29\n' }]);
  expect(createDocuments(note, { title: '첫 글', kind: '가' }, { today })[1]).toEqual({ path: '덧/첫 글.md', text: '---\ntemplate: my/note@2\n상태: 새것\n---\n가\n' });
  expect(note.guide).toBe('짧게 쓴다.');
});
it('값 안의 표기는 풀지 않고, 파일 이름에 못 쓰는 글자는 뺀다', () => {
  const [made] = createDocuments(note, { title: '../{{kind}} a/b: {{#kind}}' }, { today });
  expect(made!.path).toBe('.. {{kind}} a b {{ kind}}.md');
  expect(made!.text).toContain('# ../{{kind}} a/b: {{#kind}}\n');
});
it('빠진 항목과 없는 보기를 알린다', () => {
  expect(defaultValues(note, { today })).toEqual({ title: '', kind: '', day: today });
  expect(checkValues(note, { title: ' ', kind: '다' })).toEqual(['title', 'kind']);
  expect(() => createDocuments(note, {}, { today })).toThrow('title');
});
it('어느 틀로 만들었는지, 틀이 그 뒤에 바뀌었는지 안다', () => {
  const { text } = createDocuments(note, { title: 'a' }, { today })[0]!;
  expect(templateOf(text)).toEqual({ id: 'my/note', version: 2 });
  expect(isOutdated(text, note)).toBe(false);
  expect(isOutdated(text, { ...note, version: 3 })).toBe(true);
  expect(templateOf('본문\ntemplate: a/b@1\n')).toBeNull();
});
it('잘못된 틀은 빼고 까닭을 알린다', () => {
  const broken = (change: object) => readKits({ ...FILES, 'my/bad/template.json': JSON.stringify({ title: 'x', version: 1, files: [{ from: 'files/a.md', to: 'a.md' }], ...change }), 'my/bad/files/a.md': '{{nope}}' }, { extra: guided });
  expect(broken({}).problems[0]!.message).toContain('없는 입력 항목입니다: nope');
  expect(broken({ files: [{ from: 'files/a.md', to: '../a.md' }] }).problems[0]!.message).toContain('폴더 밖');
  expect(broken({ files: [{ from: 'files/c.md', to: 'a.md' }] }).problems[0]!.message).toContain('원본이 없습니다');
  expect(broken({ version: 0 }).kits[0]!.templates.map(({ id }) => id)).toEqual(['my/note']);
});
it('앱이 더하지 않은 칸은 모르는 칸이고, 앱의 칸이 틀의 칸을 덮지 못한다', () => {
  expect(readKits(FILES).problems[0]!.message).toContain('guide');
  const { kits: read } = readKits(FILES, { extra: { ...guided, read: () => ({ id: '가짜', color: '파랑' }) } });
  expect(findTemplate(read, 'my/note')).toMatchObject({ id: 'my/note', color: '파랑' });
});
it('우리가 넣어 둔 틀이 모두 바르다', () => {
  const files = import.meta.glob<string>('../../../templates/*/**/*.{json,md}', { query: '?raw', import: 'default', eager: true });
  const { kits: ours, problems } = readKits(Object.fromEntries(Object.entries(files).map(([path, text]) => [path.replace('../../../templates/', ''), text.replace(/\r\n/g, '\n')])), { extra: guided });
  expect(problems).toEqual([]);
  const all = ours.flatMap(({ templates }) => templates);
  expect(all.map(({ id }) => id).sort()).toEqual(['architect-kit/arc42', 'architect-kit/sdd', 'basic-kit/meeting', 'basic-kit/report', 'game-kit/gdd']);
  for (const template of all) {
    expect(template.guide).not.toBe('');
    const values = { ...defaultValues(template, { today }), ...Object.fromEntries(template.inputs.map(({ id, options }) => [id, options[0] ?? '값'])) };
    for (const { path, text } of createDocuments(template, values, { today })) expect(path + text).not.toMatch(/\{\{|\n{4}/);
  }
});

it('바탕 묶음에 다른 묶음을 덮어 합치고, boolean 입력과 역방향 추출·검증을 지원한다', () => {
  const custom = readKits(
    {
      'my/kit.json': '{"title":"내 커스텀 틀","order":1}',
      'my/note/template.json': JSON.stringify({
        title: '덮어쓴 메모',
        version: 3,
        tags: ['회의', '커스텀'],
        inputs: [
          { id: 'title', label: '제목', required: true },
          { id: 'withExtra', label: '별첨 포함', type: 'boolean' },
        ],
        files: [
          { from: 'files/a.md', to: '{{title}}.md' },
          { from: 'files/extra.md', to: '{{title}} 별첨.md', when: 'withExtra' },
        ],
        sectionNotes: [{ heading: '요약', note: '핵심 결정 3줄' }],
      }),
      'my/note/files/a.md': '# {{title}}\n{{#withExtra}}\n별첨 있음\n{{/withExtra}}\n',
      'my/note/files/extra.md': '별첨 내용\n',
    },
    { extra: guided },
  );
  expect(custom.problems).toEqual([]);
  const merged = mergeKits(kits, custom.kits);
  const overridden = findTemplate(merged, 'my/note')!;
  expect(overridden.title).toBe('덮어쓴 메모');
  expect(overridden.tags).toEqual(['회의', '커스텀']);
  expect(overridden.sectionNotes).toEqual([{ heading: '요약', note: '핵심 결정 3줄' }]);
  expect(validateTemplate(overridden)).toEqual([]);

  expect(createDocuments(overridden, { title: '테스트', withExtra: 'false' }, { today })).toHaveLength(1);
  expect(createDocuments(overridden, { title: '테스트', withExtra: 'true' }, { today })).toHaveLength(2);

  const draft = extractTemplateDraft({ title: '주간 보고.md', markdown: '---\ntemplate: basic-kit/report@1\nauthor: kim\n---\n\n# {{title}}\n\n담당: {{owner}}\n' });
  expect(draft.title).toBe('주간 보고');
  expect(draft.inputs.map((i) => i.id)).toEqual(['title', 'owner']);
  expect(draft.body).not.toContain('template:');
});
