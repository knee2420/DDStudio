import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import type { CrawlAnswer, CrawlQuestion } from 'web-crawler';

const SCOPE = { page: '맡긴 주소만', section: '맡긴 주소의 폴더 아래', site: '사이트 전체에서 찾은 쪽' };

/** 크롤러의 물음. 답은 사용자만 한다. 에이전트에게는 답하는 도구가 없다 */
export function CrawlQuestionCard({ question, who, onAnswer, onSignIn }: { question: CrawlQuestion; who: string; onAnswer: (answer: CrawlAnswer) => void; onSignIn: () => Promise<unknown> }) {
  const [signIn, setSignIn] = useState<'before' | 'open' | 'closed'>('before');
  const sites = question.sites.join(', ');
  const say = (allow: readonly string[], always = false) => onAnswer({ allow: [...allow], always });
  const kindLabel = question.kind === 'login' ? '로그인' : question.kind === 'companion' ? '동승 전환' : '허락';
  const heading =
    question.kind === 'login'
      ? `${sites}에 로그인할까요?`
      : question.kind === 'companion'
        ? `${sites}을(를) 동승 브라우저로 이어서 읽을까요?`
        : `${sites}을(를) 읽어도 될까요?`;
  return (
    <section className="bt-question" aria-label={`${who}: ${kindLabel} 물음`}>
      <strong>{who}: {heading}</strong>
      {question.kind === 'login' ? (
        <>
          <p>{question.pages}쪽이 로그인해야 보입니다. 비밀번호는 사이트의 창에만 넣고, 에이전트는 보지 않습니다.</p>
          <div className="db-row">
            <Button size="sm" variant="outline" disabled={signIn === 'open'} onClick={() => (setSignIn('open'), void onSignIn().finally(() => setSignIn('closed')))}>로그인 창 열기</Button>
            <Button size="sm" variant="primary" disabled={signIn !== 'closed'} onClick={() => say(question.sites)}>로그인했으니 이어서 읽기</Button>
            <Button size="sm" variant="ghost" onClick={() => say([])}>건너뛰기</Button>
          </div>
        </>
      ) : question.kind === 'companion' ? (
        <>
          <p>{question.pages}쪽이 백그라운드 요청에서 막혔습니다 ({question.reason}). 동승 브라우저 탭으로 이어서 읽습니다.</p>
          <div className="db-row">
            <Button size="sm" variant="primary" onClick={() => say(question.sites)}>동승 브라우저로 이어서 읽기</Button>
            <Button size="sm" variant="ghost" onClick={() => say([])}>건너뛰기</Button>
          </div>
        </>
      ) : (
        <>
          <p>{SCOPE[question.scope]}, 모두 {question.maxPages}쪽까지. 로그인하지 않고 읽습니다.</p>
          <div className="db-row">
            <Button size="sm" variant="primary" onClick={() => say(question.sites)}>이번만 허락</Button>
            <Button size="sm" variant="outline" onClick={() => say(question.sites, true)}>앞으로도 허락</Button>
            <Button size="sm" variant="ghost" onClick={() => say([])}>안 됨</Button>
          </div>
        </>
      )}
    </section>
  );
}
