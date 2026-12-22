import { createRoot } from 'react-dom/client';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { EditorView } from '../../../src/react';

// 되돌리기 기록은 편집기가 화면에 붙어야 생긴다. 그래서 화면에서 단축키로 확인한다.
test('되돌리기와 다시 실행: 고친 것을 되돌리고, 다시 실행한다', async () => {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const onChange = vi.fn();
  root.render(<EditorView markdown={'글자\n'} onChange={onChange} />);

  await userEvent.click(page.getByText('글자'));
  await userEvent.keyboard('{End}!');
  await expect.poll(() => onChange.mock.lastCall).toEqual(['글자!\n']);

  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.poll(() => onChange.mock.lastCall).toEqual(['글자\n']);

  await userEvent.keyboard('{Control>}y{/Control}');
  await expect.poll(() => onChange.mock.lastCall).toEqual(['글자!\n']);

  root.unmount();
  container.remove();
});
