import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { z } from 'zod';
import { CONTRACTS, ContractError, parseContract, type ContractName } from '../../src/index';
import { EXAMPLES } from '../examples';

const NAMES = Object.keys(CONTRACTS) as ContractName[];
const pretty = (value: unknown) => JSON.stringify(value, null, 2);

function check(name: ContractName, text: string): { ok: boolean; detail: string } {
  try {
    return { ok: true, detail: pretty(parseContract(name, CONTRACTS[name], JSON.parse(text))) };
  } catch (error) {
    if (error instanceof ContractError) return { ok: false, detail: error.issues.map((i) => `${i.path || '(전체)'}: ${i.message}`).join('\n') };
    return { ok: false, detail: `JSON을 읽을 수 없습니다: ${(error as Error).message}` };
  }
}

function Explorer({ log }: { log: (message: string) => void }) {
  const [name, setName] = useState<ContractName>('Anchor');
  const [text, setText] = useState(pretty(EXAMPLES.Anchor.valid));
  const result = check(name, text);
  const open = (next: ContractName, kind: 'valid' | 'invalid') => {
    setName(next);
    setText(pretty(EXAMPLES[next][kind]));
    log(`${next} ${kind === 'valid' ? '올바른' : '틀린'} 예시`);
  };

  return (
    <>
      <div className="db-row">
        {NAMES.map((n) => (
          <Button key={n} size="sm" variant={n === name ? 'primary' : 'outline'} onClick={() => open(n, 'valid')}>{n}</Button>
        ))}
      </div>
      <div className="db-compare">
        <div className="db-pane">
          <div className="db-row">
            <strong>값 (JSON)</strong>
            <Button size="xs" variant="ghost" onClick={() => open(name, 'invalid')}>틀린 예시 넣기</Button>
          </div>
          <textarea className="db-textarea" aria-label="계약 값" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="db-pane">
          <div className="db-row">
            <strong>검증 결과</strong>
            <Badge variant={result.ok ? 'success' : 'danger'}>{result.ok ? '통과' : '거부'}</Badge>
          </div>
          <pre className="db-pre db-pre-tall" data-testid="result">{result.detail}</pre>
        </div>
      </div>
      <details>
        <summary>JSON Schema</summary>
        <pre className="db-pre db-pre-tall" data-testid="schema">{pretty(z.toJSONSchema(CONTRACTS[name], { io: 'input' }))}</pre>
      </details>
    </>
  );
}

export default {
  group: '계약',
  order: 1,
  title: 'Contract Explorer',
  badge: 'zod',
  exportPath: 'contracts',
  description: '패키지와 앱이 주고받는 값의 모양을 고르고, 값을 고쳐 보며 통과·거부를 확인합니다.',
  render: (log) => <Explorer log={log} />,
} satisfies BookPage;
