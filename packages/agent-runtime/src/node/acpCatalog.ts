import { isProgramInstalled } from './program';

export interface AcpPreset {
  readonly id: string;
  readonly title: string;
  readonly command: string;
  readonly description: string;
  readonly installHint: string;
}

export interface AcpCandidate extends AcpPreset {
  readonly installed: boolean;
}

/** 표준 ACP 어댑터·CLI 후보 목록 */
export const ACP_PRESETS: readonly AcpPreset[] = [
  {
    id: 'claude-agent-acp',
    title: 'Claude Code (ACP)',
    command: 'claude-agent-acp',
    description: 'Anthropic Claude Code / 구독 계정을 ACP로 연결합니다',
    installHint: 'npm install -g @agentclientprotocol/claude-agent-acp',
  },
  {
    id: 'antigravity',
    title: 'Antigravity',
    command: 'agy acp --stdio',
    description: 'Antigravity 구독 계정을 ACP로 연결합니다',
    installHint: 'agy CLI 설치 및 로그인 필요',
  },
  {
    id: 'codex-acp',
    title: 'OpenAI Codex (ACP)',
    command: 'codex-acp',
    description: 'Codex 구독 계정을 ACP로 연결합니다',
    installHint: 'npm install -g @zed-industries/codex-acp',
  },
  {
    id: 'gemini-cli',
    title: 'Gemini CLI (ACP)',
    command: 'gemini --experimental-acp',
    description: 'Gemini CLI 계정을 ACP 모드로 연결합니다',
    installHint: 'npm install -g @google/gemini-cli',
  },
  {
    id: 'claude-code-acp',
    title: 'Claude Code Legacy (ACP)',
    command: 'claude-code-acp',
    description: '구형 claude-code-acp 어댑터를 연결합니다',
    installHint: 'npm install -g @zed-industries/claude-code-acp',
  },
];

/** 이 컴퓨터의 PATH를 기준으로 각 ACP 후보의 설치 여부를 함께 돌려준다 */
export function discoverAcpCandidates(): AcpCandidate[] {
  return ACP_PRESETS.map((preset) => ({ ...preset, installed: isProgramInstalled(preset.command) }));
}
