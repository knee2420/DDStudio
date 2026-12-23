import { z } from 'zod';
import type { PdfCommandName, PdfSession, PdfTool } from '../../../contract/pdf';
import { COMMANDS } from './schemas';

/** 에이전트에게 줄 도구 목록. 앱만 부르는 명령은 빠진다 */
export function pdfTools(session: PdfSession, agent: string): PdfTool[] {
  return (Object.keys(COMMANDS) as PdfCommandName[]).flatMap((name) => {
    const { access, appOnly, description, input } = COMMANDS[name];
    if (appOnly) return [];
    return [{ name, access, description, inputSchema: z.toJSONSchema(input as z.ZodType) as Record<string, unknown>, run: (value) => session.run(name, value as never, { agent }) }];
  });
}
