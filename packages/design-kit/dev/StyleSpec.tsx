import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface StyleSpecProps {
  /** 이 인자의 이름 (예: h1, Button primary, Callout tip) */
  label: string;
  /** 계산 스타일을 읽을 대상 선택자. 비우면 첫 자식 요소 */
  selector?: string;
  /** 이 인자에 연결된 --dd-* 토큰 이름들 */
  tokens?: string[];
  /** getComputedStyle에서 읽어 표로 보여 줄 CSS 속성 */
  properties?: string[];
  /** 프리셋·테마·강조색 변경 시 재계산 트리거 */
  revision: number;
  /** .dd-prose 래퍼 안에서 렌더링할지 */
  prose?: boolean;
  children: ReactNode;
}

const DEFAULT_PROPERTIES = ['font-size', 'line-height', 'padding', 'border-radius', 'color', 'background-color'];

const isColorValue = (value: string) => /^(rgb|rgba|hsl|hsla|#|color\(|oklch|lab)/i.test(value.trim());

/**
 * Design Book 핵심 블록:
 * 왼쪽/위에 실제 인자를 렌더링하고, 아래에 연결된 --dd-* 토큰과 getComputedStyle 실시간 수치를 펼친다.
 */
export function StyleSpec({
  label,
  selector,
  tokens = [],
  properties = DEFAULT_PROPERTIES,
  revision,
  prose = false,
  children,
}: StyleSpecProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [computed, setComputed] = useState<Array<{ prop: string; value: string }>>([]);
  const [resolvedTokens, setResolvedTokens] = useState<Array<{ name: string; value: string }>>([]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const target = selector ? host.querySelector<HTMLElement>(selector) : (host.firstElementChild as HTMLElement | null);
    if (!target) return;

    const style = window.getComputedStyle(target);
    setComputed(
      properties.map((prop) => ({
        prop,
        value: style.getPropertyValue(prop).trim(),
      })),
    );
    setResolvedTokens(
      tokens.map((name) => ({
        name,
        value: style.getPropertyValue(name).trim() || '(inherit)',
      })),
    );
  }, [selector, revision, tokens.join(','), properties.join(',')]);

  return (
    <div className="sb-spec">
      <div className="sb-spec-head">
        <span className="sb-spec-label">{label}</span>
        {resolvedTokens.length > 0 && (
          <div className="sb-spec-tokens">
            {resolvedTokens.map((token) => (
              <span key={token.name} className="sb-token-pill" title={token.value}>
                {isColorValue(token.value) && (
                  <span className="sb-mini-dot" style={{ background: `var(${token.name})` }} />
                )}
                <code>{token.name}</code>
              </span>
            ))}
          </div>
        )}
      </div>

      <div ref={hostRef} className={prose ? 'sb-spec-preview dd-prose' : 'sb-spec-preview'}>
        {children}
      </div>

      {computed.length > 0 && (
        <div className="sb-spec-props">
          {computed.map(({ prop, value }) => (
            <div key={prop} className="sb-spec-prop">
              <span className="sb-prop-key">{prop}</span>
              <span className="sb-prop-val">
                {isColorValue(value) && <span className="sb-mini-dot" style={{ background: value }} />}
                <code>{value}</code>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
