import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Progress } from 'design-kit/core/display/progress';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { Tabs } from 'design-kit/core/layout/tabs';
import { RotateCcw, Sliders, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createSkillUpManager } from '../../src/index';
import { createSampleProfileRegistry, createSampleTools } from '../fixtures';
import { adviseSkillUp } from '../prompts';

function ProfilesSkillUpDemo({ log }: { log: (message: string) => void }) {
  const registry = useMemo(() => createSampleProfileRegistry(), []);
  const skillUp = useMemo(() => createSkillUpManager(registry, { advise: adviseSkillUp }), [registry]);
  const allTools = useMemo(() => createSampleTools(), []);

  const [selectedId, setSelectedId] = useState('researcher');
  const [samplePrompt, setSamplePrompt] = useState('스펙 계약 정합성을 감사하고 PDF 근거를 교차 검증해줘');
  const [tick, setTick] = useState(0);
  const bump = () => setTick((t) => t + 1);

  void tick;
  const profiles = registry.list();
  const current = registry.get(selectedId) ?? profiles[0]!;
  const resolved = registry.resolve(current.id, allTools, samplePrompt);
  const versions = registry.versions(current.id);
  const summary = skillUp.summarize(current.id);
  const patches = skillUp.suggestPatches(current.id);

  const toggleRule = (ruleId: string) => {
    registry.update(current.id, (p) => ({
      ...p,
      ruleIds: p.ruleIds.includes(ruleId) ? p.ruleIds.filter((id) => id !== ruleId) : [...p.ruleIds, ruleId],
    }));
    log(`${current.name}: 규칙 ${ruleId} 토글`);
    bump();
  };

  const toggleSkill = (skillId: string) => {
    registry.update(current.id, (p) => ({
      ...p,
      skillIds: p.skillIds.includes(skillId) ? p.skillIds.filter((id) => id !== skillId) : [...p.skillIds, skillId],
    }));
    log(`${current.name}: 스킬 ${skillId} 토글`);
    bump();
  };

  const toggleMcp = (mcpId: string) => {
    registry.update(current.id, (p) => ({
      ...p,
      mcpServerIds: p.mcpServerIds.includes(mcpId) ? p.mcpServerIds.filter((id) => id !== mcpId) : [...p.mcpServerIds, mcpId],
    }));
    log(`${current.name}: MCP 서버 ${mcpId} 토글`);
    bump();
  };

  const toggleWrite = () => {
    registry.update(current.id, (p) => ({
      ...p,
      toolPolicy: { ...p.toolPolicy, allowWrite: p.toolPolicy.allowWrite === false },
    }));
    log(`${current.name}: 쓰기 권한 변경`);
    bump();
  };

  const simulateEval = (failureTag?: string) => {
    skillUp.recordRun({
      profileId: current.id,
      profileVersion: current.version,
      score: failureTag ? 0.64 : 0.94,
      latencyMs: failureTag === 'slow_or_bloated' ? 6_400 : 1_250,
      totalTokens: failureTag === 'slow_or_bloated' ? 18_500 : 3_200,
      failureTags: failureTag ? [failureTag] : [],
    });
    log(`${current.name} v${current.version} 평가 기록 (${failureTag ?? '성공 0.94'})`);
    bump();
  };

  return (
    <div className="ar-stack">
      <div className="db-row">
        {profiles.map((p) => (
          <Button key={p.id} size="sm" variant={p.id === current.id ? 'primary' : 'outline'} onClick={() => setSelectedId(p.id)}>
            {p.name} (v{p.version})
          </Button>
        ))}
      </div>

      <div className="ar-split">
        <Card variant="panel">
          <Card.Header>
            <div className="ar-head">
              <Card.Title className="ar-title-icon"><Sliders size={15} /> {current.name}</Card.Title>
              <Badge variant="accent">v{current.version} · {current.role}</Badge>
            </div>
            <Card.Description>{current.description}</Card.Description>
          </Card.Header>
          <Card.Content>
            <div className="ar-stack">
              <div>
                <div className="ar-muted">규칙 (Rules)</div>
                <div className="ar-chips">
                  {registry.rules.list().map((rule) => {
                    const active = resolved.rules.some((r) => r.id === rule.id);
                    return (
                      <Button key={rule.id} size="xs" variant={active ? 'primary' : 'outline'} onClick={() => toggleRule(rule.id)}>
                        {rule.title} ({rule.scope})
                      </Button>
                    );
                  })}
                </div>
              </div>
              <div>
                <div className="ar-muted">스킬 (SKILL.md · 프롬프트 트리거 자동 활성화)</div>
                <div className="ar-chips">
                  {registry.skills.list().map((skill) => {
                    const bound = current.skillIds.includes(skill.id);
                    const triggered = !bound && resolved.skills.some((s) => s.id === skill.id);
                    return (
                      <Button key={skill.id} size="xs" variant={bound ? 'primary' : triggered ? 'outline' : 'ghost'} onClick={() => toggleSkill(skill.id)}>
                        {skill.name}{triggered ? ' (트리거됨)' : ''}
                      </Button>
                    );
                  })}
                </div>
              </div>
              <div>
                <div className="ar-muted">MCP 서버 & 쓰기 권한 격리</div>
                <div className="ar-chips">
                  {registry.listMcpServers().map((srv) => (
                    <Button key={srv.id} size="xs" variant={current.mcpServerIds.includes(srv.id) ? 'primary' : 'outline'} onClick={() => toggleMcp(srv.id)}>
                      {srv.label}
                    </Button>
                  ))}
                  <Button size="xs" variant={current.toolPolicy.allowWrite === false ? 'outline' : 'primary'} onClick={toggleWrite}>
                    {current.toolPolicy.allowWrite === false ? '읽기 전용 (Safe)' : '쓰기 허용 (승인 필요)'}
                  </Button>
                </div>
              </div>
              <div>
                <div className="ar-muted">스킬 트리거 테스트 프롬프트</div>
                <input className="ar-input" style={{ width: '100%', boxSizing: 'border-box' }} value={samplePrompt} onChange={(e) => setSamplePrompt(e.target.value)} />
              </div>
            </div>
          </Card.Content>
        </Card>

        <Card variant="panel">
          <Card.Header>
            <div className="ar-head">
              <Card.Title className="ar-title-icon"><Sparkles size={15} /> Skill-up · 평가 기반 최적화</Card.Title>
              <Badge variant={summary.avgScore >= 0.85 ? 'success' : summary.runs === 0 ? 'neutral' : 'warning'}>
                점수 {summary.runs ? summary.avgScore : '-'}
              </Badge>
            </div>
          </Card.Header>
          <Card.Content>
            <div className="ar-stack">
              <Progress.Root value={Math.round(summary.avgScore * 100)}>
                <div className="ar-head">
                  <Progress.Label>프로파일 v{current.version} 품질 점수 ({summary.runs}회 평가)</Progress.Label>
                  <Progress.Value />
                </div>
                <Progress.Track><Progress.Indicator /></Progress.Track>
              </Progress.Root>
              <dl className="ar-metrics">
                <div><dt>평균 지연</dt><dd>{summary.avgLatencyMs} ms</dd></div>
                <div><dt>평균 토큰</dt><dd>{summary.avgTokens}</dd></div>
                <div><dt>선호 모델</dt><dd>{current.preferredModel ?? '기본'}</dd></div>
              </dl>
              <div className="db-row">
                <Button size="xs" variant="outline" onClick={() => simulateEval('missing_citation')}>실패 기록: 출처 누락</Button>
                <Button size="xs" variant="outline" onClick={() => simulateEval('slow_or_bloated')}>실패 기록: 토큰 과다</Button>
                <Button size="xs" variant="outline" onClick={() => simulateEval()}>성공 기록 (0.94)</Button>
              </div>
              {patches.map((patch) => (
                <div key={patch.id} className="ar-lane" data-state="warning">
                  <strong>추천 Skill-up 패치</strong>
                  <div className="ar-muted">{patch.reason}</div>
                  <Button size="xs" variant="primary" onClick={() => { const next = skillUp.applyPatch(patch); log(`${current.name} Skill-up → v${next.version}`); bump(); }}>
                    패치 적용 (v{current.version} → v{current.version + 1})
                  </Button>
                </div>
              ))}
              {versions.length > 1 && (
                <div className="ar-chips">
                  {versions.map((ver) => (
                    <Button key={ver.version} size="xs" variant={ver.version === current.version ? 'primary' : 'ghost'} onClick={() => { registry.rollback(current.id, ver.version); log(`v${ver.version} 롤백`); bump(); }}>
                      <RotateCcw size={11} /> v{ver.version}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </Card.Content>
        </Card>
      </div>

      <Tabs.Root defaultValue="tools">
        <Tabs.List variant="line">
          <Tabs.Tab value="tools">도구 스코핑 (허용 {resolved.tools.allowed.length} · 차단 {resolved.tools.blocked.length})</Tabs.Tab>
          <Tabs.Tab value="instruction">합성된 System Instruction</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="tools">
          <table className="ar-table">
            <thead><tr><th>도구</th><th>출처</th><th>상태</th></tr></thead>
            <tbody>
              {resolved.tools.allowed.map((t) => (
                <tr key={t.name}><td>{t.name}</td><td>{t.source ?? 'local'}</td><td><Badge variant="success">허용 ({t.effect})</Badge></td></tr>
              ))}
              {resolved.tools.blocked.map((b) => (
                <tr key={b.name}><td>{b.name}</td><td>-</td><td><Badge variant="danger">차단: {b.reason}</Badge></td></tr>
              ))}
            </tbody>
          </table>
        </Tabs.Panel>
        <Tabs.Panel value="instruction">
          <pre className="db-pre db-pre-tall">{resolved.compiledInstruction}</pre>
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

export default {
  group: '기능별 보기',
  order: 3,
  title: '2) 서브에이전트 프로파일 · Skill-up',
  badge: 'design-kit',
  exportPath: 'agent-runtime',
  description: '서브에이전트별 Rule · Skill(SKILL.md) · MCP 서버 · Tool 스코핑과, 평가 실패 패턴 기반 자동 Skill-up 패치 및 버전 롤백을 테스트합니다.',
  spec: [
    { name: 'createProfileRegistry', type: '(options) => ProfileRegistry', description: '프로파일 상속, 규칙/스킬/MCP 합성, 버전 롤백을 관리한다' },
    { name: 'createSkillUpManager', type: '(registry, { advise }) => SkillUpManager', description: '실행 평가 지표를 집계하고 실패 패턴별 최적화 패치를 제안·적용한다' },
  ],
  render: (log) => <ProfilesSkillUpDemo log={log} />,
} satisfies BookPage;
