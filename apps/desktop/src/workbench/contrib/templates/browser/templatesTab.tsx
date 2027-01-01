import './templates.css';
import type { Uri } from 'contracts';
import { Chip } from 'design-kit/core/display/chip';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { OptionSelect } from 'design-kit/core/inputs/select';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { Tabs } from 'design-kit/core/layout/tabs';
import { checkValues, createDocuments, defaultValues, namesIn, validateTemplate } from 'template-engine';
import { useEffect, useMemo, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName, joinPath } from '../../../../base/common/path';
import { isMarkdown } from '../../../../editor/common/editorRegistry';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService, useServices } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../browser/icons';
import { PlanNotice } from '../../../browser/planNotice';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import {
  getTemplateFollowUps,
  getTemplateSeeders,
  ITemplatesService,
  type AuthorDraft,
  type KitInfo,
  type TemplateInfo,
  type TemplateInputInfo,
} from '../common/templates';
import { today } from './templatesService';

const INPUT_TYPES: readonly { value: TemplateInputInfo['type']; label: string }[] = [
  { value: 'text', label: '한 줄' },
  { value: 'longText', label: '여러 줄' },
  { value: 'date', label: '날짜' },
  { value: 'boolean', label: '체크' },
  { value: 'choice', label: '선택' },
];

const stripFrontmatter = (markdown: string): string => markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trimStart();

/** 중앙 템플릿 탭: 허브(카드 갤러리) · 틀로 만들기 · 내 틀 제작/편집 */
export function TemplatesTab() {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const service = useService(ITemplatesService);
  const kits = useObservable(service.kits);
  const selectedId = useObservable(service.selectedId);
  const mode = useObservable(service.mode);
  const authorDraft = useObservable(service.authorDraft);

  if (!entitlements.has('templates')) {
    return <PlanNotice feature="templates" detail="회의록, 보고서, 설계서 등 틀을 골라 문서를 만들고, 나만의 틀을 저장해 에이전트와 함께 채웁니다." />;
  }
  if (!kits) return <div className="app-empty"><Spinner label="틀 읽는 중" /></div>;

  const all = kits.flatMap((kit) => kit.templates);
  const selected = all.find((each) => each.id === selectedId) ?? all[0] ?? null;

  const openEditorFor = (kit: KitInfo, tpl: TemplateInfo) => {
    const [, slug = tpl.id] = tpl.id.split('/');
    const firstFile = tpl.files[0];
    service.setAuthorDraft({
      templateId: tpl.id,
      kitId: kit.id,
      kitTitle: kit.title,
      templateSlug: slug,
      title: tpl.title,
      description: tpl.description,
      tags: [...tpl.tags],
      inputs: tpl.inputs.map((inp) => ({ ...inp, options: [...inp.options] })),
      criteria: [...tpl.criteria],
      guide: tpl.guide,
      body: firstFile ? (tpl.sources[firstFile.from] ?? '') : '',
      filename: firstFile?.to ?? '{{title}}.md',
    });
    service.setMode('author');
  };

  const showMode = (next: typeof mode) => {
    if (next === 'use') return selected && service.select(selected.id, 'use');
    if (next === 'author' && mode !== 'author') service.setAuthorDraft(null);
    service.setMode(next);
  };

  return (
    <div className="app-templates-shell">
      <header className="app-templates-topbar">
        <Tabs value={mode} onValueChange={showMode}>
          <Tabs.List variant="plain" aria-label="틀 화면">
            <Tabs.Tab value="hub"><Icon name="grid" size={13} /> 허브</Tabs.Tab>
            <Tabs.Tab value="use" disabled={!selected}><Icon name="file-plus" size={13} /> 틀로 만들기{selected ? ` · ${selected.title}` : ''}</Tabs.Tab>
            <Tabs.Tab value="author"><Icon name="pencil" size={13} /> {authorDraft?.templateId ? '내 틀 편집' : '새 틀 만들기'}</Tabs.Tab>
          </Tabs.List>
        </Tabs>
      </header>

      <div className="app-templates-content">
        {mode === 'hub' && <HubView kits={kits} onEdit={openEditorFor} />}
        {mode === 'use' && selected && (
          <Fill
            key={selected.id}
            template={selected}
            kit={kits.find((k) => k.templates.some((t) => t.id === selected.id))!}
            onEdit={openEditorFor}
          />
        )}
        {mode === 'author' && <AuthorView key={authorDraft?.templateId ?? authorDraft?.title ?? 'new'} draft={authorDraft} kits={kits} />}
      </div>
    </div>
  );
}

function HubView({ kits, onEdit }: { kits: readonly KitInfo[]; onEdit: (kit: KitInfo, tpl: TemplateInfo) => void }) {
  const service = useService(ITemplatesService);
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const kit of kits) {
      for (const tpl of kit.templates) {
        for (const tag of tpl.tags) set.add(tag);
      }
    }
    return [...set].sort();
  }, [kits]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return kits
      .map((kit) => ({
        ...kit,
        templates: kit.templates.filter((tpl) => {
          if (activeTag && !tpl.tags.includes(activeTag)) return false;
          if (!q) return true;
          return (
            tpl.title.toLowerCase().includes(q) ||
            tpl.description.toLowerCase().includes(q) ||
            kit.title.toLowerCase().includes(q) ||
            tpl.tags.some((t) => t.toLowerCase().includes(q))
          );
        }),
      }))
      .filter((kit) => kit.templates.length > 0);
  }, [kits, query, activeTag]);

  return (
    <div className="app-tpl-hub">
      <div className="app-tpl-hub-head">
        <div>
          <h2>틀 허브</h2>
          <p>키트별 기본 틀과 작업 폴더에 저장한 내 틀을 고르거나 새 틀을 만듭니다.</p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            service.setAuthorDraft(null);
            service.setMode('author');
          }}
        >
          <Icon name="plus" size={13} /> 새 틀 만들기
        </Button>
      </div>

      <div className="app-tpl-hub-search">
        <Input value={query} placeholder="제목, 설명, 태그로 틀 찾기…" aria-label="틀 허브 검색" onChange={(event) => setQuery(event.target.value)} />
        {allTags.length > 0 && (
          <div className="app-tpl-tags" role="group" aria-label="태그 필터">
            <Button size="xs" variant={activeTag === null ? 'subtle' : 'ghost'} aria-pressed={activeTag === null} onClick={() => setActiveTag(null)}>전체</Button>
            {allTags.map((tag) => (
              <Button key={tag} size="xs" variant={activeTag === tag ? 'subtle' : 'ghost'} aria-pressed={activeTag === tag} onClick={() => setActiveTag(activeTag === tag ? null : tag)}>#{tag}</Button>
            ))}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <p className="app-empty">조건에 맞는 틀이 없습니다.</p>
      ) : (
        filtered.map((kit) => (
          <section key={kit.id} className="app-tpl-hub-section" aria-label={kit.title}>
            <h3>
              {kit.title} <small>({kit.templates.length})</small>
            </h3>
            <div className="app-tpl-card-grid">
              {kit.templates.map((tpl) => (
                <article key={tpl.id} className="app-tpl-card">
                  <header>
                    <strong>{tpl.title}</strong>
                    <span className="app-tpl-pill" data-source={tpl.source}>{tpl.source === 'workspace' ? '내 틀' : '기본'}</span>
                  </header>
                  <p>{tpl.description || '설명 없음'}</p>
                  <div className="app-tpl-card-meta">
                    <span>파일 {tpl.files.length}개</span>
                    <span>입력 {tpl.inputs.length}개</span>
                    {tpl.criteria.length > 0 && <span>기준 {tpl.criteria.length}개</span>}
                  </div>
                  {tpl.tags.length > 0 && (
                    <div className="app-tpl-card-tags">
                      {tpl.tags.map((tag) => <span key={tag}>#{tag}</span>)}
                    </div>
                  )}
                  <footer>
                    <Button size="xs" variant="primary" onClick={() => service.select(tpl.id, 'use')}>이 틀로 만들기</Button>
                    {tpl.source === 'workspace' && (
                      <Button size="xs" variant="ghost" onClick={() => onEdit(kit, tpl)}>편집</Button>
                    )}
                  </footer>
                </article>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function Fill({ template, kit, onEdit }: { template: TemplateInfo; kit: KitInfo; onEdit: (kit: KitInfo, tpl: TemplateInfo) => void }) {
  const service = useService(ITemplatesService);
  const services = useServices();
  const editors = useService(IEditorService);
  const textFiles = useService(ITextFileService);
  const notifications = useService(INotificationService);
  const index = useService(IDocumentIndex);
  const folder = useObservable(service.folder);
  const activeEditor = useObservable(editors.active);
  const [folders, setFolders] = useState<readonly Uri[]>([]);
  const [allFiles, setAllFiles] = useState<readonly Uri[]>([]);
  const [refQuery, setRefQuery] = useState('');
  const [references, setReferences] = useState<readonly Uri[]>([]);
  const [values, setValues] = useState(() => defaultValues(template, { today: today() }));
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    void index.allFolders().then(setFolders);
    void index.all().then(setAllFiles);
  }, [index]);

  const missing = checkValues(template, values);
  const files = missing.length === 0 ? createDocuments(template, values, { today: today() }) : [];
  const activeDocUri = activeEditor?.uri && isMarkdown(activeEditor.uri) ? activeEditor.uri : null;

  const refCandidates = useMemo(() => {
    const q = refQuery.trim().toLowerCase();
    if (!q) return [];
    const selected = new Set(references);
    return allFiles.filter((uri) => !selected.has(uri) && uri.toLowerCase().includes(q)).slice(0, 6);
  }, [allFiles, refQuery, references]);

  const create = async (followUp?: ReturnType<typeof getTemplateFollowUps>[number]) => {
    setIsBusy(true);
    try {
      const uris = await service.create(template.id, values, folder);
      for (const seeder of getTemplateSeeders()) {
        await seeder.run(services, { template, uris, references, folder });
      }
      await editors.open({ uri: uris[0]!, sourceId: null, anchor: null });
      await followUp?.run(services, { title: template.title, uris });
    } catch (error) {
      notifications.error(error, '문서를 만들지 못했습니다');
    } finally {
      setIsBusy(false);
    }
  };

  const insertIntoCurrent = async () => {
    if (!activeDocUri || files.length === 0) return;
    setIsBusy(true);
    try {
      const ref = await textFiles.acquire(activeDocUri);
      try {
        const current = ref.model.text;
        const snippet = stripFrontmatter(files[0]!.text);
        const separator = current.endsWith('\n\n') || current === '' ? '' : current.endsWith('\n') ? '\n' : '\n\n';
        ref.model.setText(`${current}${separator}${snippet}`, { origin: 'person' });
      } finally {
        ref.dispose();
      }
      await editors.open({ uri: activeDocUri, sourceId: null, anchor: null });
      notifications.info(`「${baseName(activeDocUri)}」에 틀 내용을 끼워 넣었습니다`);
    } catch (error) {
      notifications.error(error, '현재 문서에 끼워 넣지 못했습니다');
    } finally {
      setIsBusy(false);
    }
  };

  const removeCustom = async () => {
    setIsBusy(true);
    try {
      await service.deleteCustom(template.id);
      notifications.info(`「${template.title}」 틀을 휴지통으로 보냈습니다`);
    } catch (error) {
      notifications.error(error, '틀을 지우지 못했습니다');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <form className="app-template-form" aria-label={template.title} onSubmit={(event) => { event.preventDefault(); if (missing.length === 0 && !isBusy) void create(); }}>
      <div className="app-tpl-form-head">
        <div>
          <span className="app-tpl-pill" data-source={template.source}>{template.source === 'workspace' ? '내 틀' : '기본'}</span>
          <h3>{template.title}</h3>
          <p>{template.description}</p>
        </div>
        {template.source === 'workspace' && (
          <div style={{ display: 'flex', gap: 6 }}>
            <Button type="button" size="xs" variant="outline" onClick={() => onEdit(kit, template)}>
              <Icon name="pencil" size={12} /> 편집
            </Button>
            <Button type="button" size="xs" variant="ghost" disabled={isBusy} onClick={() => void removeCustom()}>
              <Icon name="trash" size={12} /> 삭제
            </Button>
          </div>
        )}
      </div>

      {template.inputs.map((input) => {
        const change = (value: string) => setValues({ ...values, [input.id]: value });
        const value = values[input.id] ?? '';
        if (input.type === 'boolean') {
          const checked = value === 'true' || value === '1' || value === 'yes';
          return (
            <label key={input.id} className="app-tpl-check">
              <Checkbox checked={checked} onCheckedChange={(on) => change(on ? 'true' : '')} />
              <span>{input.label}{input.hint && <small> — {input.hint}</small>}</span>
            </label>
          );
        }
        return (
          <label key={input.id}>
            <span>{input.label}{input.required && <em aria-label="꼭 채울 것"> *</em>}</span>
            {input.type === 'choice' ? (
              <OptionSelect label={input.label} size="md" value={value} options={[{ value: '', label: input.required ? '고르세요' : '안 함' }, ...input.options.map((option) => ({ value: option, label: option }))]} onChange={change} />
            ) : input.type === 'longText' ? (
              <Textarea rows={3} value={value} placeholder={input.hint} onChange={(event) => change(event.target.value)} />
            ) : (
              <Input type={input.type === 'date' ? 'date' : 'text'} value={value} placeholder={input.hint} onChange={(event) => change(event.target.value)} />
            )}
          </label>
        );
      })}

      <label>
        <span>만들 폴더</span>
        <OptionSelect label="만들 폴더" size="md" value={folder} options={[{ value: '', label: '맨 위' }, ...folders.map((each) => ({ value: each, label: each }))]} onChange={(next) => service.setFolder(next)} />
      </label>

      <section className="app-tpl-refs" aria-label="참고 자료 연결">
        <h4>함께 담을 참고 자료 (선택)</h4>
        <p><small>여기서 고른 문서는 새 문서의 서재에 자동으로 담깁니다.</small></p>
        {references.length > 0 && (
          <div className="app-tpl-ref-chips">
            {references.map((uri) => (
              <Chip key={uri} title={uri} removeLabel={`${baseName(uri)} 빼기`} onRemove={() => setReferences(references.filter((r) => r !== uri))}><span>{baseName(uri)}</span></Chip>
            ))}
          </div>
        )}
        <Input value={refQuery} placeholder="작업 폴더 문서 이름으로 찾기…" aria-label="참고 자료 검색" onChange={(event) => setRefQuery(event.target.value)} />
        {refCandidates.length > 0 && (
          <div className="app-tpl-ref-list">
            {refCandidates.map((uri) => (
              <Pressable
                key={uri}
                variant="row"
                onClick={() => {
                  setReferences([...references, uri]);
                  setRefQuery('');
                }}
              >
                + {uri}
              </Pressable>
            ))}
          </div>
        )}
      </section>

      <section aria-label="만들 파일">
        <h4>만들 파일</h4>
        {missing.length > 0 ? (
          <p>채울 것: {missing.map((id) => template.inputs.find((input) => input.id === id)?.label ?? id).join(', ')}</p>
        ) : (
          files.map(({ path, text }) => (
            <Disclosure key={path} summary={joinPath(folder, path)}><pre>{text}</pre></Disclosure>
          ))
        )}
      </section>

      {template.criteria.length > 0 && (
        <section>
          <h4>다 됐는지의 기준</h4>
          <ul>{template.criteria.map((each) => <li key={each}>{each}</li>)}</ul>
        </section>
      )}

      {template.guide && (
        <Disclosure summary="작성 지침 미리 보기"><pre>{template.guide}</pre></Disclosure>
      )}

      <footer>
        <Button type="submit" variant="primary" disabled={missing.length > 0 || isBusy}>문서 만들기</Button>
        {activeDocUri && (
          <Button type="button" variant="subtle" disabled={missing.length > 0 || isBusy} onClick={() => void insertIntoCurrent()}>
            현재 문서에 끼워 넣기
          </Button>
        )}
        {getTemplateFollowUps().map((followUp) => (
          <Button key={followUp.id} type="button" variant="outline" disabled={missing.length > 0 || isBusy} onClick={() => void create(followUp)}>
            {followUp.label}
          </Button>
        ))}
      </footer>
    </form>
  );
}

const DEFAULT_INPUT: TemplateInputInfo = { id: 'title', label: '제목', type: 'text', required: true, default: '', hint: '', options: [] };

function AuthorView({ draft, kits }: { draft: AuthorDraft | null; kits: readonly KitInfo[] }) {
  const service = useService(ITemplatesService);
  const notifications = useService(INotificationService);
  const workspaceKits = kits.filter((k) => k.templates.some((t) => t.source === 'workspace'));

  const [kitTitle, setKitTitle] = useState(draft?.kitTitle ?? workspaceKits[0]?.title ?? '내 틀');
  const [kitId, setKitId] = useState(draft?.kitId ?? workspaceKits[0]?.id ?? 'my-kit');
  const [title, setTitle] = useState(draft?.title ?? '');
  const templateSlug = draft?.templateSlug ?? '';
  const [description, setDescription] = useState(draft?.description ?? '');
  const [tagsText, setTagsText] = useState(draft?.tags.join(', ') ?? '');
  const [filename, setFilename] = useState(draft?.filename ?? '{{title}}.md');
  const [inputs, setInputs] = useState<TemplateInputInfo[]>(draft?.inputs.length ? draft.inputs : [DEFAULT_INPUT]);
  const [body, setBody] = useState(draft?.body ?? '# {{title}}\n\n## 요약\n\n## 내용\n');
  const [criteriaText, setCriteriaText] = useState(draft?.criteria.join('\n') ?? '');
  const [guide, setGuide] = useState(draft?.guide ?? '');
  const [isSaving, setIsSaving] = useState(false);

  const detectedVars = useMemo(() => {
    const set = new Set([...namesIn(body), ...namesIn(filename)]);
    set.delete('today');
    return [...set];
  }, [body, filename]);

  const missingInputs = useMemo(() => {
    const declared = new Set(inputs.map((i) => i.id));
    return detectedVars.filter((name) => !declared.has(name));
  }, [detectedVars, inputs]);

  const tags = useMemo(() => tagsText.split(',').map((t) => t.trim()).filter(Boolean), [tagsText]);
  const criteria = useMemo(() => criteriaText.split('\n').map((c) => c.trim()).filter(Boolean), [criteriaText]);

  const problems = useMemo(
    () =>
      validateTemplate({
        inputs,
        files: [{ from: 'files/main.md', to: filename, when: null }],
        sources: { 'files/main.md': body },
      }),
    [inputs, filename, body],
  );

  const addMissingInputs = () => {
    setInputs([
      ...inputs,
      ...missingInputs.map((id) => ({ id, label: id, type: 'text' as const, required: false, default: '', hint: '', options: [] })),
    ]);
  };

  const updateInput = (index: number, patch: Partial<TemplateInputInfo>) => {
    setInputs(inputs.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const save = async () => {
    if (!title.trim()) {
      notifications.info('틀 이름을 적어 주세요');
      return;
    }
    setIsSaving(true);
    try {
      await service.saveCustom({
        kitId: kitId.trim() || 'my-kit',
        kitTitle: kitTitle.trim() || '내 틀',
        templateSlug: templateSlug.trim() || title.trim(),
        title: title.trim(),
        description: description.trim(),
        tags,
        inputs: inputs.filter((i) => i.id.trim() !== ''),
        criteria,
        guide,
        body,
        filename: filename.trim() || '{{title}}.md',
      });
      notifications.info(`「${title.trim()}」 틀을 작업 폴더에 저장했습니다`);
    } catch (error) {
      notifications.error(error, '틀을 저장하지 못했습니다');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className="app-template-form" aria-label="내 틀 만들기" onSubmit={(event) => { event.preventDefault(); if (!isSaving && problems.length === 0) void save(); }}>
      <h3>{draft?.templateId ? `「${draft.title}」 편집` : '새 내 틀 만들기'}</h3>
      <p>작업 폴더의 <code>.ddstudio/templates/</code> 아래에 저장되며, 바로 좌측 패널과 허브에 나타납니다.</p>

      <div className="app-tpl-two-col">
        <label>
          <span>틀 이름 <em>*</em></span>
          <Input value={title} placeholder="예: 주간 업무 보고" onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>
          <span>저장 키트 이름</span>
          <Input
            value={kitTitle}
            placeholder="내 틀"
            onChange={(event) => {
              setKitTitle(event.target.value);
              if (!draft?.templateId) setKitId(event.target.value);
            }}
          />
        </label>
      </div>

      <label>
        <span>설명</span>
        <Input value={description} placeholder="이 틀이 언제 쓰이는지 한 줄 설명" onChange={(event) => setDescription(event.target.value)} />
      </label>

      <div className="app-tpl-two-col">
        <label>
          <span>만들 파일 이름</span>
          <Input value={filename} placeholder="{{today}}-{{title}}.md" onChange={(event) => setFilename(event.target.value)} />
        </label>
        <label>
          <span>태그 (쉼표로 구분)</span>
          <Input value={tagsText} placeholder="보고서, 주간" onChange={(event) => setTagsText(event.target.value)} />
        </label>
      </div>

      {missingInputs.length > 0 && (
        <div className="app-tpl-warn">
          <span>본문/파일명에 아직 등록되지 않은 변수: {missingInputs.map((v) => `{{${v}}}`).join(', ')}</span>
          <Button type="button" size="xs" variant="outline" onClick={addMissingInputs}>자동 추가</Button>
        </div>
      )}

      <section className="app-tpl-inputs-editor" aria-label="입력 항목">
        <h4>입력 항목</h4>
        {inputs.map((item, idx) => (
          <div key={idx} className="app-tpl-input-row">
            <Input value={item.id} placeholder="변수 ID" aria-label="변수 ID" onChange={(event) => updateInput(idx, { id: event.target.value })} />
            <Input value={item.label} placeholder="표시 이름" aria-label="표시 이름" onChange={(event) => updateInput(idx, { label: event.target.value })} />
            <OptionSelect label="입력 종류" size="md" value={item.type} options={INPUT_TYPES} onChange={(type) => updateInput(idx, { type })} />
            <Button type="button" size="xs" variant="ghost" onClick={() => setInputs(inputs.filter((_, i) => i !== idx))}>삭제</Button>
          </div>
        ))}
        <div>
          <Button
            type="button"
            size="xs"
            variant="subtle"
            onClick={() => setInputs([...inputs, { id: `field${inputs.length + 1}`, label: `항목 ${inputs.length + 1}`, type: 'text', required: false, default: '', hint: '', options: [] }])}
          >
            <Icon name="plus" size={12} /> 입력 항목 추가
          </Button>
        </div>
      </section>

      <label>
        <span>본문 마크다운 ({'{{변수}}'} 사용 가능)</span>
        <Textarea rows={10} value={body} onChange={(event) => setBody(event.target.value)} />
      </label>

      <label>
        <span>완료 기준 (한 줄에 하나씩 — 검토 탭과 AI 지침에 반영)</span>
        <Textarea rows={3} value={criteriaText} placeholder="핵심 결론이 첫 단락에 요약되어 있는가" onChange={(event) => setCriteriaText(event.target.value)} />
      </label>

      <label>
        <span>AI 작성 지침 (선택)</span>
        <Textarea rows={3} value={guide} placeholder="이 틀로 문서를 채울 때 에이전트가 지킬 규칙" onChange={(event) => setGuide(event.target.value)} />
      </label>

      {problems.length > 0 && (
        <ul className="app-tpl-problems" role="alert">
          {problems.map((p, i) => <li key={i}>{p}</li>)}
        </ul>
      )}

      <footer>
        <Button type="submit" variant="primary" disabled={isSaving || problems.length > 0 || !title.trim()}>
          {isSaving ? '저장 중…' : '작업 폴더에 틀 저장'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => service.setMode('hub')}>취소</Button>
      </footer>
    </form>
  );
}
