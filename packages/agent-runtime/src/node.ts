// Node에서만 도는 것: 다른 에이전트를 프로그램으로 띄우고, 우리 도구를 내놓는다
export { ACP_PRESETS, discoverAcpCandidates, type AcpCandidate, type AcpPreset } from './node/acpCatalog';
export { launchAcpProcess, type AcpProcess } from './node/acpProcess';
export { isProgramInstalled, splitCommand } from './node/program';
export { serveTools, toMcpToolName, type ServedTools } from './node/toolServer';
export { readUsageByCommand, type UsagePool } from './node/usageCommand';
