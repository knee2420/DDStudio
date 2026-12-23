import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { Button } from 'design-kit/core/inputs/button';
import { useCallback, useState } from 'react';
import type { ApprovePdfCommand, PdfCommandName, PdfSession } from '../src/index';
import { pdfTools } from '../src/react';

export interface AgentStep {
  tool: PdfCommandName;
  why: string;
  input: unknown;
}
export interface AgentLine {
  tool: string;
  why: string;
  result: string;
  failed: boolean;
}

/** 정해 둔 순서대로 도구를 부르는 흉내 에이전트. 도구와 권한 검사는 실제 것이다 */
export function useAgent(session: PdfSession | null, name: string) {
  const [lines, setLines] = useState<AgentLine[]>([]);
  const [busy, setBusy] = useState(false);
  const work = async (steps: AgentStep[]) => {
    if (!session) return;
    const tools = pdfTools(session, name);
    setBusy(true);
    setLines([]);
    for (const { tool, why, input } of steps) {
      const line = await tools.find((one) => one.name === tool)!.run(input).then(
        (output) => ({ tool, why, result: summary(output), failed: false }),
        (error: unknown) => ({ tool, why, result: error instanceof Error ? error.message : String(error), failed: true }),
      );
      setLines((previous) => [...previous, line]);
    }
    setBusy(false);
  };
  return { lines, busy, work };
}

/** 결과를 읽기 좋게 줄인다. 바이트는 크기만 */
export const show = (output: unknown) => JSON.stringify(output, (_key, value: unknown) => (value instanceof Uint8Array ? `바이트 ${value.length.toLocaleString()}개` : typeof value === 'number' ? Math.round(value * 1000) / 1000 : value), 2);
const summary = (output: unknown) => {
  const text = show(output).replace(/\s+/g, ' ');
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
};

export function AgentLog({ lines }: { lines: readonly AgentLine[] }) {
  return (
    <ol className="renderer-agent" aria-label="에이전트가 한 일">
      {lines.map((line, index) => (
        <li key={index} data-failed={line.failed}>
          <strong>{line.why}</strong> <code>{line.tool}</code>
          <small>{line.result}</small>
        </li>
      ))}
    </ol>
  );
}

const QUESTIONS: Partial<Record<PdfCommandName, string>> = {
  applyRedactions: '가리기 후보를 문서에서 영구히 지우려고 합니다. 되돌릴 수 없습니다.',
  deletePages: '쪽을 지우려고 합니다. 실행 취소로 되돌릴 수 있습니다.',
};

/** 에이전트가 위험한 명령을 부르면 사용자에게 묻는다. 앱도 이렇게 잇는다 */
export function useApproval() {
  const [request, setRequest] = useState<{ agent: string; command: PdfCommandName; answer: (yes: boolean) => void } | null>(null);
  const approve = useCallback<ApprovePdfCommand>(({ agent, command }) => new Promise((resolve) => {
    setRequest({ agent, command, answer: (yes) => { setRequest(null); resolve(yes); } });
  }), []);
  const dialog = (
    <AlertDialog.Root open={request !== null} onOpenChange={(open) => !open && request?.answer(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title>{request?.agent}의 요청을 허락할까요?</AlertDialog.Title>
            <AlertDialog.Description>{request && QUESTIONS[request.command]}</AlertDialog.Description>
            <AlertDialog.Footer>
              <Button variant="outline" onClick={() => request?.answer(false)}>거절</Button>
              <Button variant="danger" onClick={() => request?.answer(true)}>허락</Button>
            </AlertDialog.Footer>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
  return { approve, dialog };
}
