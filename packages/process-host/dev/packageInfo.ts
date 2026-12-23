export interface PackageInfo {
  id: string;
  /** npm에서 부르는 이름, 또는 내장 기능의 이름 */
  name: string;
  group: '실행' | '계산 나누기' | '종료와 상태' | '통신';
  /** core: 앱에 들어감, compare: 스토리북에서 비교만 함, builtin: 설치 없이 들어 있음 */
  use: 'core' | 'compare' | 'builtin';
  version?: string;
  license: string;
  does: string;
  cannot: string;
  /** process-host에서 부르는 이름 */
  api: string;
  /** DDStudio에서 쓸 곳, 또는 고르지 않은 이유 */
  role: string;
}

export const USE_LABEL = { core: '앱에 들어감', compare: '비교용', builtin: '내장' } as const;

/** 설계 문서의 process-host 목록. 순서가 곧 스토리북의 순서다 */
export const PACKAGES: PackageInfo[] = [
  { id: 'execa', name: 'execa', group: '실행', use: 'core', version: '10.2.1', license: 'MIT', does: 'claude, python, npm 같은 외부 프로그램을 실행하고 입력과 출력을 주고받는다', cannot: '죽은 프로그램을 다시 켜기, 격리, 사람이 쓰는 터미널 화면', api: 'runCommand · findCommand', role: '에이전트 CLI를 켜고, 에이전트가 시킨 명령을 실행한다' },
  { id: 'tinyexec', name: 'tinyexec', group: '실행', use: 'compare', version: '1.6.0', license: 'MIT', does: '외부 프로그램을 간단히 실행한다. execa의 최소판', cannot: '입력과 출력의 세밀한 조절', api: '-', role: 'execa와 역할이 겹쳐 앱에는 넣지 않았다' },
  { id: 'child-process', name: 'node:child_process', group: '실행', use: 'builtin', license: 'Node 내장', does: '모든 프로세스 실행의 바탕', cannot: 'Windows에서 npm 같은 .cmd 프로그램을 바로 실행하기', api: 'nodeProcess', role: 'Electron 밖에서 우리 작업자를 띄운다' },
  { id: 'utility-process', name: 'utilityProcess', group: '실행', use: 'builtin', license: 'Electron 내장 (MIT)', does: '앱과 떨어진 프로세스에서 우리 JS를 돌린다', cannot: 'claude, python 같은 외부 프로그램', api: 'electronProcess', role: '크롤러와 PDF 분석처럼 우리가 만든 무거운 도구를 돌린다' },
  { id: 'worker-threads', name: 'node:worker_threads', group: '계산 나누기', use: 'builtin', license: 'Node 내장', does: '같은 프로세스 안에서 계산만 따로 돌린다', cannot: '앱을 사고에서 지키기. 프로세스가 죽으면 함께 죽는다', api: 'createThreadPool', role: '스레드 풀의 바탕' },
  { id: 'piscina', name: 'piscina', group: '계산 나누기', use: 'core', version: '5.4.0', license: 'MIT', does: '스레드 여러 개에 계산을 나누고 줄을 세운다', cannot: '외부 프로그램 실행, 프로세스 단위 분리', api: 'createThreadPool', role: '글자 비교, 색인 계산처럼 짧고 무거운 일' },
  { id: 'tinypool', name: 'tinypool', group: '계산 나누기', use: 'compare', version: '2.2.0', license: 'MIT', does: 'piscina의 작은 판. 스레드와 프로세스 중에 고를 수 있다', cannot: 'piscina의 세밀한 기능', api: '-', role: 'piscina와 역할이 겹쳐 앱에는 넣지 않았다' },
  { id: 'taskkill', name: 'taskkill · process group', group: '종료와 상태', use: 'builtin', license: '운영체제 내장', does: '딸린 프로그램까지 한 번에 끝낸다', cannot: '무엇이 딸려 있는지 보여 주기', api: 'killTree', role: '에이전트를 멈출 때 에이전트가 띄운 것까지 정리한다' },
  { id: 'tree-kill', name: 'tree-kill', group: '종료와 상태', use: 'compare', version: '1.2.2', license: 'MIT', does: 'taskkill과 같은 일을 운영체제에 맞춰 대신 한다', cannot: '-', api: '-', role: 'killTree가 이미 같은 일을 해서 앱에는 넣지 않았다' },
  { id: 'pidtree', name: 'pidtree', group: '종료와 상태', use: 'core', version: '1.0.0', license: 'MIT', does: '프로세스에 딸린 프로그램의 목록을 준다', cannot: '사용량 보기, 끝내기', api: 'inspectTree', role: '"이 에이전트가 띄운 것" 목록' },
  { id: 'pidusage', name: 'pidusage', group: '종료와 상태', use: 'core', version: '4.1.1', license: 'MIT', does: '프로세스의 CPU와 메모리 사용량을 준다', cannot: '멈췄는지 판단하기', api: 'inspectTree', role: '에이전트별 사용량 표시' },
  { id: 'vscode-jsonrpc', name: 'vscode-jsonrpc', group: '통신', use: 'core', version: '10.0.2', license: 'MIT', does: '요청, 답, 알림, 취소를 주고받고 기록한다', cannot: 'ACP. 메시지를 나누는 형식이 다르다', api: 'createProcessHost', role: '우리가 만든 작업자와 대화한다' },
  { id: 'birpc', name: 'birpc', group: '통신', use: 'compare', version: '4.2.0', license: 'MIT', does: '양쪽이 서로의 함수를 부른다', cannot: '표준 취소와 자세한 추적', api: '-', role: 'vscode-jsonrpc로 충분해 앱에는 넣지 않았다' },
  { id: 'comlink', name: 'comlink', group: '통신', use: 'compare', version: '4.4.2', license: 'Apache-2.0', does: '스레드 안의 함수와 객체를 내 것처럼 쓴다', cannot: '별도 프로세스와 통신하기', api: '-', role: '프로세스 통신이 필요해 앱에는 넣지 않았다' },
  { id: 'message-channel', name: 'MessageChannelMain', group: '통신', use: 'builtin', license: 'Electron 내장 (MIT)', does: 'Electron 프로세스끼리 직접 이어 준다', cannot: '외부 프로그램과 통신하기', api: 'electronProcess', role: '앱과 작업자, 화면과 작업자를 잇는다' },
];
