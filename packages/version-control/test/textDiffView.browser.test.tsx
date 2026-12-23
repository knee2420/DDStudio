import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { TextDiffView } from '../src/react';

it('바뀐 줄만 지운 줄과 더한 줄로 보여 주고, 내용이 바뀌면 따라간다', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  onTestFinished(() => {
    root.unmount();
    host.remove();
  });
  const shown = () => {
    const shadow = host.querySelector('diffs-container')?.shadowRoot;
    const lines = (type: string) => [...(shadow?.querySelectorAll(`[data-line][data-line-type="${type}"]`) ?? [])].map((line) => line.textContent!.trim());
    return { removed: lines('change-deletion'), added: lines('change-addition') };
  };
  root.render(<TextDiffView path="a.md" before={'같은 줄\n옛 줄\n'} after={'같은 줄\n새 줄\n'} />);
  await expect.poll(shown).toEqual({ removed: ['옛 줄'], added: ['새 줄'] });
  root.render(<TextDiffView path="a.md" before={'같은 줄\n옛 줄\n'} after={'같은 줄\n옛 줄\n끝 줄\n'} layout="unified" theme="dark" />);
  await expect.poll(shown).toEqual({ removed: [], added: ['끝 줄'] });
});
