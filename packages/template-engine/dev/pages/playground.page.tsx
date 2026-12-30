import type { BookPage } from 'dev-book';
import { useState } from 'react';
import { checkValues, createDocuments, defaultValues, readKits } from '../../src/index';
import { guided } from '../guidedTemplates';

const files = import.meta.glob<string>('../../../../templates/*/**/*.{json,md}', { query: '?raw', import: 'default', eager: true });
const { kits, problems } = readKits(Object.fromEntries(Object.entries(files).map(([path, text]) => [path.replace('../../../../templates/', ''), text.replace(/\r\n/g, '\n')])), { extra: guided });
const templates = kits.flatMap((kit) => kit.templates);
const today = new Date().toISOString().slice(0, 10);

/** 틀을 고르고 항목을 채우면 만들 파일이 바로 보인다 */
function Playground() {
  const [id, setId] = useState(templates[0]!.id);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const template = templates.find((each) => each.id === id)!;
  const values = { ...defaultValues(template, { today }), ...typed };
  const missing = checkValues(template, values);
  return (
    <div className="db-pane">
      {problems.map(({ path, message }) => <p key={path} role="alert">{path}: {message}</p>)}
      <select aria-label="틀" value={id} onChange={(event) => { setId(event.target.value); setTyped({}); }}>
        {templates.map((each) => <option key={each.id} value={each.id}>{each.title}</option>)}
      </select>
      {template.inputs.map((input) => (
        <p key={input.id}><label>{input.label}{input.required && ' *'} <input aria-label={input.label} placeholder={input.options.join(', ') || input.hint} value={values[input.id]} onChange={(event) => setTyped({ ...typed, [input.id]: event.target.value })} /></label></p>
      ))}
      {template.criteria.length > 0 && <p>기준: {template.criteria.join(' / ')}</p>}
      <section aria-label="만들 파일">
        {missing.length > 0 ? <p>채울 것: {missing.map((each) => template.inputs.find((input) => input.id === each)!.label).join(', ')}</p> : createDocuments(template, values, { today }).map(({ path, text }) => <div key={path}><strong>{path}</strong><pre>{text}</pre></div>)}
      </section>
    </div>
  );
}
export default {
  group: '써 보기', order: 1, title: '틀로 문서 만들기', badge: 'live', exportPath: 'template-engine',
  description: '맨 위 templates 폴더의 틀을 골라 채워 봅니다.',
  render: () => <Playground />,
} satisfies BookPage;
