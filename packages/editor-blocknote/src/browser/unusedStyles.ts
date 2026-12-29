/**
 * BlockNote의 CSS에서 우리가 쓰지 않는데 화면만 느리게 하는 규칙을 걷어 낸다.
 *
 * BlockNote의 수정 제안(`@blocknote/core/y`)이 쓰는 `.bn-suggestion-…` 규칙 가운데 `:has()`가 든 것이다. 맞는 요소가 없어도,
 * 표의 손잡이처럼 작은 것이 생기고 사라질 때마다 문서 전체의 모양을 다시 셈하게 한다. 우리 수정 제안(contrib/suggestions)은
 * 이 이름을 쓰지 않는다. BlockNote의 것을 켜게 되면 이 파일을 지운다.
 */
export function isUnusedSlowRule(selector: string): boolean {
  if (!selector.includes(':has(')) return false;
  return withoutNot(selector).includes('.bn-suggestion-');
}

/** `:not(…)`에 적힌 이름은 없어야 맞는 것이라, 그 이름을 쓴다는 뜻이 아니다 */
function withoutNot(selector: string): string {
  let rest = selector;
  for (let from = rest.indexOf(':not('); from >= 0; from = rest.indexOf(':not(')) {
    let end = from + ':not('.length;
    for (let depth = 1; depth > 0 && end < rest.length; end += 1) depth += rest[end] === '(' ? 1 : rest[end] === ')' ? -1 : 0;
    rest = rest.slice(0, from) + rest.slice(end);
  }
  return rest;
}

const cleaned = new WeakSet<CSSStyleSheet>();

/** 아직 보지 않은 CSS만 본다. 편집기를 열 때마다 불러도 된다. 걷어 낸 규칙의 선택자를 돌려준다 */
export function removeUnusedStyles(root: Document = document): string[] {
  const removed: string[] = [];
  for (const sheet of root.styleSheets) {
    if (cleaned.has(sheet)) continue;
    cleaned.add(sheet);
    // 다른 주소에서 온 CSS는 읽을 수 없다. BlockNote의 것은 앱에 묶여 있다
    try {
      removeFrom(sheet, removed);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error;
    }
  }
  return removed;
}

function removeFrom(group: CSSStyleSheet | CSSGroupingRule, removed: string[]): void {
  for (let index = group.cssRules.length - 1; index >= 0; index -= 1) {
    const rule = group.cssRules[index]!;
    if (rule instanceof CSSStyleRule) {
      if (!isUnusedSlowRule(rule.selectorText)) continue;
      removed.push(rule.selectorText);
      group.deleteRule(index);
    } else if (rule instanceof CSSGroupingRule) {
      removeFrom(rule, removed);
    }
  }
}
