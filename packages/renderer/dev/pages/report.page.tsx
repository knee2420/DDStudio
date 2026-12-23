import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { evidenceMarkers, firstPlace, toEvidenceTag, type Evidence, type EvidenceCheck, type PdfSession, type RendererTarget } from '../../src/index';
import { DEFAULT_PROVIDERS, RendererView } from '../../src/react';
import '../dev.css';
import { useSample } from '../samples';

interface Claim {
  id: string;
  text: string;
  quote: string;
}
/** 에이전트가 썼다고 치는 보고서. 세 번째 인용은 일부러 숫자를 틀렸고, 네 번째는 쪽이 갈린다 */
const CLAIMS: Claim[] = [
  { id: '1', text: '사무실 커피 구독은 2년 사이 빠르게 퍼졌다.', quote: '커피 구독을 이용하는 곳은 전체의 38%였다. 2년 전 같은 조사의 21%보다 크게 늘었다.' },
  { id: '2', text: '비용보다 관리 부담을 덜려는 수요가 크다.', quote: '구독을 시작한 가장 큰 이유는 비용이 아니라 관리 부담이었다.' },
  { id: '3', text: '시장은 해마다 두 자릿수로 커지고 있다.', quote: '연평균 성장률은 71.5%이며, 지금 추세가 이어지면 2028년에는 1,710억 원에 이를 것' },
  { id: '4', text: '지역에서는 배송보다 빠른 수리가 해지를 막는다.', quote: '조사팀은 배송 거점을 늘리는 것보다 지역 수리 업체와 손잡고 이틀 안에 고쳐 주는 약속을 내거는 편이 해지를 줄이는 데 더 효과가 크다고 보았다.' },
];

function Report({ log }: { log: (message: string) => void }) {
  const source = useSample('report');
  const [session, setSession] = useState<PdfSession | null>(null);
  const [claims, setClaims] = useState(CLAIMS);
  const [checks, setChecks] = useState<Record<string, EvidenceCheck>>({});
  const [target, setTarget] = useState<RendererTarget | null>(null);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let live = true;
    void Promise.all(claims.map(async ({ id, quote }) => {
      const { evidence } = await session.run('locate', { quote });
      return [id, await session.run('checkEvidence', { evidence: evidence ?? { quote, parts: [] } })] as const;
    })).then((entries) => live && setChecks(Object.fromEntries(entries)));
    return () => void (live = false);
  }, [session, claims]);

  const markers = useMemo(() => claims.flatMap(({ id }) => {
    const check = checks[id];
    return check?.ok ? evidenceMarkers(id, check.evidence, { kind: 'evidence', label: `근거 ${id}` }) : [];
  }), [claims, checks]);
  const open = (id: string) => {
    const check = checks[id];
    const place = check?.ok && firstPlace(check.evidence.parts);
    if (!place) return;
    setActive(id);
    setTarget({ ...place });
  };
  const onCite = useCallback((evidence: Evidence) => {
    setClaims((previous) => [...previous, { id: String(previous.length + 1), text: '(내가 고른 글)', quote: evidence.quote }]);
    log(`인용: ${toEvidenceTag('시장조사.pdf', evidence)}`);
  }, [log]);

  return (
    <div className="renderer-split">
      <article className="renderer-paper" aria-label="보고서">
        <h3>소형 사무실 커피 구독, 들어갈 만한가</h3>
        {claims.map(({ id, text, quote }) => {
          const check = checks[id];
          return (
            <section key={id} data-active={active === id}>
              <p>{text} <button type="button" className="renderer-cite" aria-label={`인용 ${id}`} disabled={!check?.ok} onClick={() => open(id)}>{id}</button></p>
              <blockquote>{quote}</blockquote>
              {check && (check.ok ? <Badge variant="success">{firstPlace(check.evidence.parts)?.page}쪽에서 확인</Badge> : (
                <div className="db-row">
                  <Badge variant="danger">원문에 없는 인용</Badge>
                  {check.suggestion && (
                    <>
                      <small>{check.suggestion.page}쪽의 비슷한 글: {check.suggestion.text}</small>
                      <Button size="xs" onClick={() => setClaims((previous) => previous.map((claim) => (claim.id === id ? { ...claim, quote: check.suggestion!.text } : claim)))}>원문으로 고치기</Button>
                    </>
                  )}
                </div>
              ))}
            </section>
          );
        })}
      </article>
      <div className="renderer-demo">
        {source && (
          <RendererView
            providers={DEFAULT_PROVIDERS}
            source={source}
            markers={markers}
            target={target}
            activeMarker={active}
            onSession={setSession}
            onCite={onCite}
            onError={(message) => log(`열지 못함: ${message}`)}
            onMarkerClick={(marker) => { setActive(marker.group ?? null); log(`원문에서 누름: ${marker.label}`); }}
          />
        )}
      </div>
    </div>
  );
}

export default {
  group: '시나리오',
  order: 1,
  title: '보고서와 근거',
  badge: '인용',
  exportPath: 'renderer/react',
  description: '왼쪽 보고서의 번호를 누르면 원문의 그 줄로 가서 강조합니다. 3번은 일부러 틀린 인용이라 원문으로 고쳐 볼 수 있고, 4번은 다음 쪽으로 이어집니다. PDF의 글을 끌어서 고르고 [인용]을 누르면 보고서에 들어갑니다.',
  spec: [
    { name: "run('locate')", type: '{ quote } => { evidence, suggestion }', description: '인용문의 줄별 자리. 줄바꿈과 쪽이 갈려도 찾는다' },
    { name: "run('checkEvidence')", type: '{ evidence } => { ok } | { reason }', description: '글과 자리가 원문과 맞는지. 주장을 뒷받침하는지는 에이전트가 판단한다' },
    { name: 'target / activeMarker', type: '{ page, region } / string', description: '근거 자리로 가고 강조한다' },
    { name: 'onCite', type: '(evidence) => void', description: '사용자가 고른 글을 인용할 때' },
  ],
  render: (log) => <Report log={log} />,
} satisfies BookPage;
