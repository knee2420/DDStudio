import type { Evaluation, Gap, Round } from 'contracts';
import { useEffect, useState } from 'react';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { TargetText } from '../../../browser/activityRow';

const LEVELS: Readonly<Record<Gap['level'], string>> = { must: '꼭', nice: '되면 좋음', cannot: '고칠 수 없음' };

function Picture({ round: { imageId, number } }: { round: Round }) {
  const sources = useService(ISourcesService);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    if (imageId) void sources.image(imageId, 800).then((next) => !left && setUrl(next), () => undefined);
    return () => void (left = true);
  }, [sources, imageId]);
  return url && <img src={url} alt={`${number}번째 모습`} />;
}
function Gaps({ gaps, evaluation }: { gaps: readonly Gap[]; evaluation: Evaluation }) {
  if (gaps.length === 0) return <p>덜 된 점이 없습니다</p>;
  return (
    <ul>
      {gaps.map((gap) => (
        <li key={gap.id} data-level={gap.level}>
          <small>{LEVELS[gap.level]}</small> <TargetText target={gap.target}>{gap.what}</TargetText>
          <p>→ {gap.fix}{gap.criterionId && <small> · {evaluation.criteria.find((criterion) => criterion.id === gap.criterionId)?.text}</small>}</p>
        </li>
      ))}
    </ul>
  );
}
const Heading = ({ round: { number, passed, total, change } }: { round: Round }) => <h3>{number}번째 <b data-all={passed === total}>{passed}/{total}</b>{change && <small> · {change}</small>}</h3>;

/** 첫 번째부터 차례로 */
export function RoundList({ evaluation }: { evaluation: Evaluation }) {
  return evaluation.rounds.map((round) => <article key={round.number}><Heading round={round} /><Picture round={round} /><Gaps gaps={round.gaps} evaluation={evaluation} /></article>);
}
/** 처음과 지금의 모습을 나란히 */
export function BeforeAfter({ evaluation }: { evaluation: Evaluation }) {
  const first = evaluation.rounds[0];
  const last = evaluation.rounds.at(-1);
  if (!first || !last || first === last) return <RoundList evaluation={evaluation} />;
  return <><div className="app-before-after">{[first, last].map((round) => <article key={round.number}><Heading round={round} /><Picture round={round} /><Gaps gaps={round.gaps} evaluation={evaluation} /></article>)}</div>{evaluation.rounds.length > 2 && <details><summary>사이의 평가 {evaluation.rounds.length - 2}</summary><RoundList evaluation={{ ...evaluation, rounds: evaluation.rounds.slice(1, -1) }} /></details>}</>;
}
