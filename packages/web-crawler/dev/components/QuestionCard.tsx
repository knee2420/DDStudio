import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import type { CrawlAnswer, CrawlQuestion } from '../../src/index';

const SCOPE = { page: '맡긴 주소만', section: '맡긴 주소의 폴더 아래', site: '사이트 전체에서 찾은 쪽' };

/** 크롤러가 사용자에게 묻는 것. 앱에서도 이 내용이 다 보여야 한다 */
export function QuestionCard({ question, onAnswer, onSignIn }: { question: CrawlQuestion; onAnswer: (answer: CrawlAnswer) => void; onSignIn: () => Promise<unknown> }) {
  const [off, setOff] = useState<string[]>([]);
  const [opened, setOpened] = useState<'no' | 'open' | 'closed'>('no');
  const allow = question.sites.filter((site) => !off.includes(site));
  if (question.kind === 'login') {
    return (
      <section className="wc-question" aria-label="로그인 물음">
        <h3>{question.sites[0]}에 로그인할까요?</h3>
        <p>{question.pages}쪽이 로그인해야 보입니다. 비밀번호는 이 사이트의 창에만 넣습니다. 앱과 에이전트는 비밀번호를 보지 않습니다.</p>
        <p>이어서 읽으면 내 계정으로 읽습니다. 자동으로 읽는 것을 막는 사이트도 있으니 약관을 확인하세요.</p>
        <div className="db-row">
          <Button size="sm" variant="outline" disabled={opened === 'open'} onClick={() => (setOpened('open'), void onSignIn().finally(() => setOpened('closed')))}>{opened === 'open' ? '로그인 창이 열려 있음' : '로그인 창 열기'}</Button>
          <Button size="sm" variant="primary" disabled={opened !== 'closed'} onClick={() => onAnswer({ allow, always: false })}>로그인했으니 이어서 읽기</Button>
          <Button size="sm" variant="ghost" onClick={() => onAnswer({ allow: [], always: false })}>건너뛰기</Button>
        </div>
      </section>
    );
  }
  if (question.kind === 'companion') {
    return (
      <section className="wc-question" aria-label="동승 전환 물음">
        <h3>{question.sites[0]}을(를) 동승 브라우저로 이어서 읽을까요?</h3>
        <p>{question.pages}쪽이 백그라운드 수집에서 막혔습니다 ({question.reason}).</p>
        <p>동승 브라우저(연결된 Chrome 확장 또는 내장 브라우저)의 격리 탭 그룹에서 화면을 직접 읽어 본문·프레임·스냅샷을 가져옵니다. 민감 입력 칸은 자동으로 마스킹됩니다.</p>
        <div className="db-row">
          <Button size="sm" variant="primary" onClick={() => onAnswer({ allow, always: false })}>동승 브라우저로 이어서 읽기</Button>
          <Button size="sm" variant="ghost" onClick={() => onAnswer({ allow: [], always: false })}>건너뛰기</Button>
        </div>
      </section>
    );
  }
  return (
    <section className="wc-question" aria-label="허락 물음">
      <h3>{question.moved ? '다른 사이트로 옮겨 갑니다. 읽어도 될까요?' : '이 사이트를 읽어도 될까요?'}</h3>
      {question.sites.map((site) => (
        <label key={site}>
          <input type="checkbox" checked={!off.includes(site)} onChange={() => setOff(off.includes(site) ? off.filter((one) => one !== site) : [...off, site])} /> {site}
        </label>
      ))}
      <p>{SCOPE[question.scope]}, 모두 {question.maxPages}쪽까지. 로그인하지 않고 읽으며, 읽지 말라고 적은 곳은 건너뜁니다.</p>
      <div className="db-row">
        <Button size="sm" variant="primary" disabled={allow.length === 0} onClick={() => onAnswer({ allow, always: false })}>이번만 허락</Button>
        <Button size="sm" variant="outline" disabled={allow.length === 0} onClick={() => onAnswer({ allow, always: true })}>앞으로도 허락</Button>
        <Button size="sm" variant="ghost" onClick={() => onAnswer({ allow: [], always: false })}>안 됨</Button>
      </div>
    </section>
  );
}
