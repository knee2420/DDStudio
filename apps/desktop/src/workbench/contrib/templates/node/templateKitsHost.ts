import { mergeKits, readKits } from 'template-engine';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { ILogService } from '../../../../platform/log/common/log';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { templateExtra } from '../common/templateExtra';
import { TemplateFolderSetting } from '../common/templates';

// 맨 위 templates 폴더를 앱에 함께 묶는다
const ROOT = '../../../../../../../templates/';
const builtinRaw = import.meta.glob<string>('../../../../../../../templates/*/**/*.{json,md}', { query: '?raw', import: 'default', eager: true });
const { kits: builtinKits, problems: builtinProblems } = readKits(
  Object.fromEntries(Object.entries(builtinRaw).map(([path, text]) => [path.slice(ROOT.length), text.replace(/\r\n/g, '\n')])),
  { extra: templateExtra('builtin') },
);

type Kits = typeof builtinKits;

/** 내 틀을 두는 작업 폴더 안의 자리 */
export const CUSTOM_ROOT = TemplateFolderSetting.initial;

async function loadWorkspaceKits(workspaces: IWorkspaceHostService, log: ILogService): Promise<Kits> {
  const provider = workspaces.current?.files;
  if (!provider) return [];
  const exists = await provider.exists(CUSTOM_ROOT).catch(() => false);
  if (!exists) return [];
  const entries = await provider.listNames(CUSTOM_ROOT, { recursive: true }).catch(() => []);
  const relevant = entries.filter((entry) => entry.kind === 'file' && /\.(json|md|outline)$/i.test(entry.path));
  if (relevant.length === 0) return [];
  const prefix = `${CUSTOM_ROOT}/`;
  const files: Record<string, string> = {};
  await Promise.all(
    relevant.map(async (entry) => {
      try {
        const { content } = await provider.readFile(entry.path);
        const rel = entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path;
        files[rel] = content.replace(/\r\n/g, '\n');
      } catch {
        // 읽지 못한 파일은 건너뛴다
      }
    }),
  );
  const { kits, problems } = readKits(files, { extra: templateExtra('workspace') });
  for (const { path, message } of problems) log.warn(`내 틀을 읽지 못했습니다 (${path}): ${message}`);
  return kits;
}

export const ITemplateKitsHost = createServiceIdentifier<ITemplateKitsHost>('templateKitsHost');
export interface ITemplateKitsHost {
  /** 마지막으로 읽은 틀 모두 (기본 + 내 틀) */
  readonly current: Kits;
  /** 작업 폴더의 내 틀을 다시 읽는다 */
  refresh(): Promise<Kits>;
}

class TemplateKitsHost implements ITemplateKitsHost {
  current: Kits = builtinKits;

  constructor(
    private readonly workspaces: IWorkspaceHostService,
    private readonly log: ILogService,
  ) {
    for (const { path, message } of builtinProblems) log.error('틀을 읽지 못했습니다', new Error(`${path}: ${message}`));
  }

  async refresh(): Promise<Kits> {
    this.current = mergeKits(builtinKits, await loadWorkspaceKits(this.workspaces, this.log));
    return this.current;
  }
}
registerSingleton(ITemplateKitsHost, TemplateKitsHost, [IWorkspaceHostService, ILogService]);
