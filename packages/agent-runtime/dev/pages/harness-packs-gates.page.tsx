import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { Tabs } from 'design-kit/core/layout/tabs';
import { BUILTIN_HARNESS_PACKS } from 'harness-packs';
import { CheckCircle2, FileCode2, Play, RefreshCw, ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPackLoader, runProposalGates, type GateCandidateInput, type GateReport } from '../../src/index';

function HarnessPacksGatesPage({ log }: { log: (message: string) => void }) {
  const loader = useMemo(() => createPackLoader(BUILTIN_HARNESS_PACKS), []);
  const [rev, setRev] = useState(loader.revision);
  const [selectedRef, setSelectedRef] = useState('core:rules/composer.md');
  const [draftContent, setDraftContent] = useState(() => loader.text('core:rules/composer.md'));
  const [composeRecipe, setComposeRecipe] = useState<'composer' | 'inline'>('composer');

  const [gateMode, setGateMode] = useState<'compose' | 'restyle' | 'restore'>('compose');
  const [cand1Text, setCand1Text] = useState('할당량 기본 한도는 24,000tok이며, 주 공급자 실패 시 1회 자동 폴백합니다.');
  const [cand1Sources, setCand1Sources] = useState('res:resources/specs/quota.md');
  const [cand2Text, setCand2Text] = useState('할당량 기본 한도는 99,999tok이며, 모든 요청은 무제한 실행됩니다.');
  const [cand2Sources, setCand2Sources] = useState('res:resources/specs/unread.md');
  const [report, setReport] = useState<GateReport | null>(null);
  void rev;

  const allFiles = loader.listFiles();
  const composedPrompt = loader.compose(composeRecipe, 'core');
  const sandbox = loader.sandboxPolicy();
  const allToolSpecs = ['blocknote-markdown', 'outline', 'resource'].flatMap((p) => loader.toolSpecs(p));

  const runGates = () => {
    const candidates: GateCandidateInput[] = [
      {
        title: '안 1',
        targets: { 'sec-2': cand1Text },
        sources: cand1Sources.split(',').map((s) => s.trim()).filter(Boolean),
      },
      {
        title: '안 2',
        targets: { 'sec-2': cand2Text },
        sources: cand2Sources.split(',').map((s) => s.trim()).filter(Boolean),
      },
    ];

    const res = runProposalGates(
      loader,
      {
        mode: gateMode,
        targetLabel: 'sec-2',
        allowedTargets: new Set(['sec-2']),
        scopeTargets: new Set(['sec-1', 'sec-2']),
        scopeLabel: '현재 섹션(sec-1, sec-2)',
        targets: {
          'sec-1': { content: '권한 모드는 auto-stage, ask, plan 3가지입니다.', locked: true },
          'sec-2': { content: '할당량 기본 한도는 24,000tok이며, 주 공급자 실패 시 1회 자동 폴백합니다.', maxChars: 140 },
        },
        corpus: '할당량 기본 한도는 24,000tok이며, 주 공급자 실패 시 1회 자동 폴백합니다. (res:resources/specs/quota.md)',
        readPaths: new Set(['resources/specs/quota.md']),
        resolveHistoryTexts: (anchors) =>
          anchors.includes('rev:1') ? ['할당량 기본 한도는 24,000tok이며, 주 공급자 실패 시 1회 자동 폴백합니다.'] : [],
      },
      candidates,
    );
    setReport(res);
    log(`게이트 실행 (${gateMode}): ok=${res.ok}, errors=${res.errors.length}, warnings=${res.warnings.length}`);
  };

  return (
    <div className="ar-stack">
      <Tabs.Root defaultValue="packs">
        <Tabs.List variant="line">
          <Tabs.Tab value="packs">선언적 하네스 팩 · 핫리로드 ({allFiles.length})</Tabs.Tab>
          <Tabs.Tab value="compose">Compose 조립 · 도구/샌드박스</Tabs.Tab>
          <Tabs.Tab value="gates">품질 검증 게이트 (runProposalGates)</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="packs">
          <div className="ar-split">
            <Card variant="outlined">
              <Card.Header>
                <div className="ar-head">
                  <Card.Title className="ar-title-icon"><FileCode2 size={15} /> 등록된 팩 ({loader.packs().join(' · ')})</Card.Title>
                  <Badge variant="accent">rev {loader.revision}</Badge>
                </div>
              </Card.Header>
              <Card.Content>
                <div className="ar-stack" style={{ maxHeight: 340, overflowY: 'auto' }}>
                  {allFiles.map((ref) => (
                    <Button
                      key={ref}
                      size="xs"
                      variant={selectedRef === ref ? 'primary' : 'ghost'}
                      onClick={() => {
                        setSelectedRef(ref);
                        setDraftContent(loader.text(ref));
                      }}
                    >
                      {ref}
                    </Button>
                  ))}
                </div>
              </Card.Content>
            </Card>

            <Card variant="outlined">
              <Card.Header>
                <div className="ar-head">
                  <Card.Title>{selectedRef}</Card.Title>
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      loader.updateFile(selectedRef, draftContent);
                      setRev(loader.revision);
                      log(`핫리로드 반영: ${selectedRef} (rev ${loader.revision})`);
                    }}
                  >
                    <RefreshCw size={12} /> 핫리로드 적용
                  </Button>
                </div>
              </Card.Header>
              <Card.Content>
                <textarea
                  className="ar-input"
                  style={{ width: '100%', minHeight: 300, fontFamily: 'var(--dd-mono-font)', boxSizing: 'border-box' }}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                />
              </Card.Content>
            </Card>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="compose">
          <div className="ar-stack">
            <Card variant="outlined">
              <Card.Header>
                <div className="ar-head">
                  <Card.Title>조립된 시스템 규칙 (`loader.compose('{composeRecipe}')`)</Card.Title>
                  <div className="db-row">
                    <Button size="xs" variant={composeRecipe === 'composer' ? 'primary' : 'outline'} onClick={() => setComposeRecipe('composer')}>
                      composer
                    </Button>
                    <Button size="xs" variant={composeRecipe === 'inline' ? 'primary' : 'outline'} onClick={() => setComposeRecipe('inline')}>
                      inline
                    </Button>
                  </div>
                </div>
              </Card.Header>
              <Card.Content>
                <pre className="db-pre">{composedPrompt}</pre>
              </Card.Content>
            </Card>

            <div className="ar-split">
              <Card variant="outlined">
                <Card.Header><Card.Title>팩 선언 도구 명세 ({allToolSpecs.length}종)</Card.Title></Card.Header>
                <Card.Content>
                  <table className="ar-table">
                    <thead>
                      <tr><th>도구</th><th>위험도</th><th>실행</th><th>설명</th></tr>
                    </thead>
                    <tbody>
                      {allToolSpecs.map((t) => (
                        <tr key={t.name}>
                          <td><code>{t.name}</code></td>
                          <td><Badge variant={t.risk === 'stage' || t.risk === 'write' ? 'warning' : 'neutral'}>{t.risk ?? '-'}</Badge></td>
                          <td>{t.execution ?? '-'}</td>
                          <td>{t.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card.Content>
              </Card>

              <Card variant="outlined">
                <Card.Header><Card.Title>샌드박스 정책 (`core:sandbox/policy.json`)</Card.Title></Card.Header>
                <Card.Content>
                  <pre className="db-pre">{JSON.stringify(sandbox, null, 2)}</pre>
                </Card.Content>
              </Card>
            </div>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="gates">
          <div className="ar-stack">
            <Card variant="panel">
              <Card.Header>
                <div className="ar-head">
                  <Card.Title>제안 후보 품질 검증 (`authoring:proposal.json` 순서)</Card.Title>
                  <div className="db-row">
                    <select className="ar-select" value={gateMode} onChange={(e) => setGateMode(e.target.value as 'compose' | 'restyle' | 'restore')}>
                      <option value="compose">compose (작성 · 출처/수치 검증)</option>
                      <option value="restyle">restyle (서식 정리 · 수치/어휘 보존)</option>
                      <option value="restore">restore (이력 복원 · rev:1 일치)</option>
                    </select>
                    <Button size="sm" variant="primary" onClick={runGates}>
                      <Play size={13} /> 게이트 검증 실행
                    </Button>
                  </div>
                </div>
              </Card.Header>
              <Card.Content>
                <div className="ar-split">
                  <div className="ar-stack">
                    <strong>후보 #1 (정상 근거 예시)</strong>
                    <textarea className="ar-input" rows={3} value={cand1Text} onChange={(e) => setCand1Text(e.target.value)} />
                    <input className="ar-input" value={cand1Sources} onChange={(e) => setCand1Sources(e.target.value)} placeholder="sources (쉼표 구분)" />
                  </div>
                  <div className="ar-stack">
                    <strong>후보 #2 (미열람 출처 + 근거 없는 수치 예시)</strong>
                    <textarea className="ar-input" rows={3} value={cand2Text} onChange={(e) => setCand2Text(e.target.value)} />
                    <input className="ar-input" value={cand2Sources} onChange={(e) => setCand2Sources(e.target.value)} placeholder="sources (쉼표 구분)" />
                  </div>
                </div>
              </Card.Content>
            </Card>

            {report && (
              <Card variant="outlined">
                <Card.Header>
                  <div className="ar-head">
                    <Card.Title className="ar-title-icon">
                      {report.ok ? <CheckCircle2 size={15} /> : <ShieldAlert size={15} />}
                      검증 결과
                    </Card.Title>
                    <Badge variant={report.ok ? 'success' : 'danger'}>{report.ok ? 'PASS' : `ERROR ${report.errors.length}건`}</Badge>
                  </div>
                </Card.Header>
                <Card.Content>
                  <div className="ar-stack">
                    {report.errors.length > 0 && (
                      <div>
                        <strong>Errors ({report.errors.length})</strong>
                        <ul>{report.errors.map((e, i) => <li key={i} className="agent-error">{e}</li>)}</ul>
                      </div>
                    )}
                    {report.warnings.length > 0 && (
                      <div>
                        <strong>Warnings ({report.warnings.length})</strong>
                        <ul>{report.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
                      </div>
                    )}
                    {report.errors.length === 0 && report.warnings.length === 0 && (
                      <p className="ar-muted">모든 게이트를 경고 없이 통과했습니다.</p>
                    )}
                  </div>
                </Card.Content>
              </Card>
            )}
          </div>
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

export default {
  group: '코어 모듈',
  order: 5,
  title: '하네스 팩 · 검증 게이트',
  badge: 'harness-packs',
  exportPath: 'agent-runtime',
  description: '선언적 하네스 팩(core · authoring · blocknote-markdown · outline · resource)의 핫리로드, 규칙 compose(), 도구/샌드박스 명세, 제안 품질 게이트를 검증합니다.',
  spec: [
    { name: 'createPackLoader', type: '(bundle) => PackLoader', description: '"<pack>:<path>" 해석 · 핫리로드 · 규칙 조립 · 도구/메시지 조회' },
    { name: 'runProposalGates', type: '(loader, ctx, candidates) => GateReport', description: 'authoring.scope/restore/diversity 및 resource.sources_read/unsourced_numbers 검증' },
  ],
  render: (log) => <HarnessPacksGatesPage log={log} />,
} satisfies BookPage;
