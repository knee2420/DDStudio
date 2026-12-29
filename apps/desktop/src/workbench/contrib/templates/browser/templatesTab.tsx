import './templates.css';
import type { Uri } from 'contracts';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { checkValues, createDocuments, defaultValues } from 'template-engine';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { joinPath } from '../../../../base/common/path';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService, useServices } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { PlanNotice } from '../../../browser/planNotice';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { getTemplateFollowUps, ITemplatesService, type KitInfo } from '../common/templates';
import { today } from './templatesService';

type Template = KitInfo['templates'][number];

/** 틀을 고르고, 항목을 채우고, 만들 파일을 보고, 만든다 */
export function TemplatesTab() {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const kits = useObservable(useService(ITemplatesService).kits);
  const [id, setId] = useState<string | null>(null);
  if (!entitlements.has('templates')) return <PlanNotice feature="templates" detail="회의록, 보고서, 설계서, 게임 기획서의 틀을 골라 문서를 만들고, 에이전트가 지침대로 채웁니다." />;
  if (!kits) return <div className="app-empty"><Spinner label="틀 읽는 중" /></div>;
  const all = kits.flatMap((kit) => kit.templates);
  const template = all.find((each) => each.id === id) ?? all[0]!;
  return (
    <div className="app-templates">
      <nav aria-label="틀">
        {kits.map((kit) => (
          <section key={kit.id}>
            <h4>{kit.title}</h4>
            {kit.templates.map((each) => <button key={each.id} type="button" aria-pressed={each === template} onClick={() => setId(each.id)}><strong>{each.title}</strong><small>{each.description}</small></button>)}
          </section>
        ))}
      </nav>
      <Fill key={template.id} template={template} />
    </div>
  );
}

function Fill({ template }: { template: Template }) {
  const service = useService(ITemplatesService);
  const services = useServices();
  const editors = useService(IEditorService);
  const notifications = useService(INotificationService);
  const index = useService(IDocumentIndex);
  const folder = useObservable(service.folder);
  const [folders, setFolders] = useState<readonly Uri[]>([]);
  const [values, setValues] = useState(() => defaultValues(template, { today: today() }));
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => void index.allFolders().then(setFolders), [index]);
  const missing = checkValues(template, values);
  const files = missing.length === 0 ? createDocuments(template, values, { today: today() }) : [];
  const create = async (followUp?: ReturnType<typeof getTemplateFollowUps>[number]) => {
    setIsBusy(true);
    try {
      const uris = await service.create(template.id, values, folder);
      await editors.open({ uri: uris[0]!, sourceId: null, anchor: null });
      await followUp?.run(services, { title: template.title, uris });
    } catch (error) {
      notifications.error(error, '문서를 만들지 못했습니다');
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <form className="app-template-form" aria-label={template.title} onSubmit={(event) => { event.preventDefault(); if (missing.length === 0 && !isBusy) void create(); }}>
      <h3>{template.title}</h3>
      <p>{template.description}</p>
      {template.inputs.map((input) => {
        const change = (value: string) => setValues({ ...values, [input.id]: value });
        const value = values[input.id] ?? '';
        return (
          <label key={input.id}>
            <span>{input.label}{input.required && <em aria-label="꼭 채울 것"> *</em>}</span>
            {input.type === 'choice' ? (
              <select value={value} onChange={(event) => change(event.target.value)}><option value="">{input.required ? '고르세요' : '안 함'}</option>{input.options.map((option) => <option key={option}>{option}</option>)}</select>
            ) : input.type === 'longText' ? (
              <textarea rows={3} value={value} placeholder={input.hint} onChange={(event) => change(event.target.value)} />
            ) : (
              <Input type={input.type === 'date' ? 'date' : 'text'} value={value} placeholder={input.hint} onChange={(event) => change(event.target.value)} />
            )}
          </label>
        );
      })}
      <label><span>만들 폴더</span><select value={folder} onChange={(event) => service.setFolder(event.target.value)}><option value="">맨 위</option>{folders.map((each) => <option key={each}>{each}</option>)}</select></label>
      <section aria-label="만들 파일">
        <h4>만들 파일</h4>
        {missing.length > 0 ? <p>채울 것: {missing.map((id) => template.inputs.find((input) => input.id === id)!.label).join(', ')}</p> : files.map(({ path, text }) => <details key={path}><summary>{joinPath(folder, path)}</summary><pre>{text}</pre></details>)}
      </section>
      {template.criteria.length > 0 && <section><h4>다 됐는지의 기준</h4><ul>{template.criteria.map((each) => <li key={each}>{each}</li>)}</ul></section>}
      <footer>
        <Button type="submit" variant="primary" disabled={missing.length > 0 || isBusy}>문서 만들기</Button>
        {getTemplateFollowUps().map((followUp) => <Button key={followUp.id} type="button" variant="outline" disabled={missing.length > 0 || isBusy} onClick={() => void create(followUp)}>{followUp.label}</Button>)}
      </footer>
    </form>
  );
}
