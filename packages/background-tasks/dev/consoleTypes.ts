import type { CrawlQuestion } from 'web-crawler';
import type { JobView, SeatStatus } from '../src/index';

export interface KindView {
  name: string;
  label: string;
  uses: string[];
  group: string;
  retry: string;
  afterRestart: string;
  timeout: string;
  place: string;
  /** 지금 맡길 수 없으면 그 까닭 */
  refused: string | null;
}
export interface ConsoleView {
  jobs: JobView[];
  seats: SeatStatus[];
  /** 맡긴 에이전트가 받은 말 */
  heard: string[];
  loggedIn: boolean;
  sandbox: boolean;
}

/** 한 번에 고르는 준비된 상황 */
export const PRESETS = [
  { id: 'web', title: 'URL 30개 읽기', look: '한 사이트에 2개씩만 갑니다. 안 된 것마다 까닭이 남습니다. [로그인하기]를 누르고 [안 된 것만 다시]를 눌러 보세요.' },
  { id: 'docs', title: '문서 더미 뜯기', look: '12개 가운데 하나가 일꾼 프로세스를 죽입니다. 나머지는 끝까지 갑니다.' },
  { id: 'pdf', title: '긴 PDF에서 덱 뽑기', look: '쪽 읽기가 딸린 작업으로 보입니다. 도중에 [앱이 갑자기 꺼짐]을 누르면 남은 묶음부터 이어집니다.' },
  { id: 'team', title: '메인 둘과 보조 여섯', look: '모델 자리는 2개뿐이지만 막히지 않습니다. 메인 하나를 멈추면 그 보조도 멈춥니다.' },
  { id: 'ask', title: '사람에게 묻기', look: '답을 기다리는 동안 자리를 내놓습니다. 그 사이 다른 일을 맡겨 보세요.' },
  { id: 'stubborn', title: '말을 안 듣는 일', look: '[멈추기]를 누르면 「멈추는 중」으로 있다가, 강제로 끝난 뒤에 「멈춤」이 됩니다.' },
  { id: 'code', title: '코드 실행', look: '격리할 곳이 없으면 맡기는 순간 거절합니다. [격리할 곳 두기]를 켜고 다시 해 보세요.' },
] as const;
export type PresetId = (typeof PRESETS)[number]['id'];

/** 에이전트와 웹 콘솔. 크롤러, Electron, agent-runtime이 진짜다 */
export interface TeamView {
  engine: string;
  /** 진짜 에이전트를 부르는 명령. 비어 있으면 흉내 */
  command: string;
  jobs: JobView[];
  seats: SeatStatus[];
  questions: { itemId: string; detail: CrawlQuestion }[];
  /** 지금과 가장 많았을 때 함께 진행한 수 */
  together: { now: number; most: number };
}
export type TeamResult = { kind: 'page'; url: string; title: string; html: string } | { kind: 'answer'; name: string; answer: string; steps: string[] };
export const TEAM_PRESETS = [
  { id: 'two', title: '메인 둘이 웹 조사', look: '메인마다 보조 셋에게 나눠 맡기고, 보조마다 웹을 읽습니다. 사이트를 읽어도 되는지는 메인마다 한 번만 묻습니다. 회원 조사는 로그인도 묻습니다.' },
  { id: 'news', title: '신문 전체 모으기', look: '보조 하나가 사이트 지도에서 기사를 찾아 한 쪽씩 읽습니다. 도중에 메인을 멈추면 크롤러까지 멈춥니다.' },
  { id: 'crawl', title: '에이전트 없이 모으기', look: '웹 모으기만 맡깁니다. 읽는 도중 [앱이 갑자기 꺼짐]을 눌러 보세요. 읽은 쪽은 다시 읽지 않습니다.' },
] as const;
export type TeamPresetId = (typeof TEAM_PRESETS)[number]['id'];

/** 화면이 서버에 부를 수 있는 것 */
export const METHODS = ['view', 'reset', 'submit', 'stop', 'rerun', 'answer', 'forget', 'login', 'crash', 'sandbox', 'kinds', 'team', 'teamStart', 'teamCrawlUrl', 'teamAnswer', 'teamSignIn', 'teamStop', 'teamCrash', 'teamCommand', 'teamReset', 'teamResult', 'scenarios', 'runScenario'] as const;
export type Method = (typeof METHODS)[number];
