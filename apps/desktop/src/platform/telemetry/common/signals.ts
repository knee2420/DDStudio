import { BASE_SIGNALS, type Signal } from 'telemetry';

/**
 * 앱이 남기는 값의 등록표. 새 값은 여기에 한 줄을 더하고, `budget`을 적으면 넘었을 때 사건으로 남는다.
 * 걸린 시간(span)은 기준을 둘 것만 적는다. 등록하지 않은 값을 남기면 시험이 막는다
 */
export const APP_SIGNALS: readonly Signal[] = [
  ...BASE_SIGNALS,
  { name: 'render.commit_ms', kind: 'metric', shape: 'window', per: ['id'], what: '화면의 한 영역을 다시 그리는 데 쓴 시간', budget: { category: 'render', warn: 24, critical: 80, stat: 'max' } },
  { name: 'render.anchor_measure_ms', kind: 'metric', shape: 'window', what: '글 위에 겹칠 자리를 다시 잰 시간', budget: { category: 'render', warn: 16, critical: 50, stat: 'max' } },
  { name: 'render.decorations_ms', kind: 'metric', shape: 'window', what: '파일 목록의 표시를 합친 시간', budget: { category: 'render', warn: 12, critical: 40, stat: 'max' } },
  { name: 'render.tab_decorations_ms', kind: 'metric', shape: 'window', what: '탭의 표시를 합친 시간' },
  { name: 'features.embeds.mount', kind: 'metric', shape: 'window', what: '글 안의 상자에 파일을 그린 시간' },
  { name: 'features.sectionNotes.place', kind: 'metric', shape: 'window', what: '메모의 자리를 찾은 시간' },
  { name: 'features.comments.layout', kind: 'metric', shape: 'window', what: '댓글 표시를 늘어놓은 시간' },
  { name: 'features.sessions.marks', kind: 'metric', shape: 'window', what: '시킨 자리의 이름표를 늘어놓은 시간', budget: { category: 'render', warn: 16, critical: 50, stat: 'max' } },
  { name: 'features.sessions.follow', kind: 'metric', shape: 'window', what: '글이 바뀔 때 시킨 자리를 따라간 시간', budget: { category: 'render', warn: 16, critical: 50, stat: 'max' } },
  { name: 'features.review.compare', kind: 'metric', shape: 'window', what: '승인할 곳을 찾느라 두 글을 견준 시간', budget: { category: 'render', warn: 50, critical: 200, stat: 'max' } },
  { name: 'features.webWatch.frame', kind: 'metric', shape: 'window', what: '지켜보는 칸에 보일 숨은 창의 화면 한 장을 만든 시간. kb는 그림의 크기', budget: { category: 'render', warn: 300, critical: 1_000, stat: 'max' } },
  { name: 'editor.engine_ms', kind: 'metric', shape: 'window', per: ['operation'], what: '문서 엔진을 한 번 부른 시간. 읽기, 표기 읽기, 각주, 표, 속성' },
  { name: 'process.private', kind: 'metric', shape: 'point', per: ['process_type', 'pid'], what: '프로세스가 혼자 쓰는 메모리' },
  { name: 'process.private_total', kind: 'metric', shape: 'point', what: '앱만 쓰는 메모리를 모두 더한 것. 다른 앱과 견줄 때는 이것으로' },
  { name: 'process.outside', kind: 'metric', shape: 'point', per: ['program', 'pid'], what: '앱이 띄운 바깥 프로그램의 메모리. orphan이면 띄운 쪽이 끝났는데 남은 것', budget: { category: 'memory', warn: 1200, critical: 2500, consecutive: 2 } },
  { name: 'process.leftover_mb', kind: 'metric', shape: 'point', what: '맡긴 일이 끝나고 10초 뒤, 시작하기 전보다 늘어난 메모리', budget: { category: 'memory', warn: 200, critical: 500 } },
  { name: 'process.leftover_pages', kind: 'metric', shape: 'point', what: '맡긴 일이 끝났는데 남은 숨은 창', budget: { category: 'memory', warn: 1, critical: 3 } },
  { name: 'process.leftover_programs', kind: 'metric', shape: 'point', what: '맡긴 일이 끝났는데 남은 바깥 프로그램', budget: { category: 'memory', warn: 1, critical: 3 } },
  { name: 'render.images_kb', kind: 'metric', shape: 'window', what: '화면이 붙들고 있는 그림의 크기' },
  { name: 'render.task_rows', kind: 'metric', shape: 'window', what: '지금 하는 일의 줄 수. held는 화면이 기억하는 모든 일의 줄' },
  { name: 'agent.gap_ms', kind: 'metric', shape: 'window', per: ['after', 'before'], what: '모델도 도구도 사람도 일하지 않은 틈', budget: { category: 'tasks', warn: 5_000, critical: 20_000, stat: 'max' } },
  { name: 'agent.connect', kind: 'span', shape: 'point', what: '바깥 에이전트를 켜고 대화를 열기까지', budget: { category: 'tasks', warn: 10_000, critical: 30_000 } },
  { name: 'tasks.wait_ms', kind: 'metric', shape: 'window', per: ['kind'], what: '맡긴 뒤 시작할 때까지 자리를 기다린 시간', budget: { category: 'tasks', warn: 60_000, critical: 300_000 } },
  { name: 'tasks.seats', kind: 'metric', shape: 'window', per: ['resource'], what: '자원마다 함께 쓴 자리의 수. limit을 넘으면 안 된다' },
  { name: 'tasks.moves', kind: 'metric', shape: 'count', per: ['kind', 'to'], what: '상태가 바뀐 횟수' },
  { name: 'tasks.overdue_ms', kind: 'metric', shape: 'point', per: ['kind'], what: '멈추라고 했는데 아직 돌고 있는 시간', budget: { category: 'tasks', warn: 1_000, critical: 30_000 } },
  { name: 'tasks.open', kind: 'span', shape: 'point', what: '앱을 켤 때 하다 만 일을 다시 잇는 시간', budget: { category: 'tasks', warn: 1_000, critical: 5_000 } },
  { name: 'tasks.tidy', kind: 'span', shape: 'point', what: '끝난 줄을 정리한 시간', budget: { category: 'tasks', warn: 100, critical: 500 } },
  { name: 'web.clicks', kind: 'metric', shape: 'count', per: ['place'], what: '2초 동안 누른 횟수. 편집기, 입력 칸, 단추, 그 밖' },
  { name: 'web.inputs', kind: 'metric', shape: 'count', per: ['place'], what: '2초 동안 적거나 지운 횟수. 적은 글은 남기지 않는다' },
  { name: 'files.watch_burst', kind: 'metric', shape: 'count', what: '2초 동안 바뀐 파일의 수' },
  { name: 'ipc.rate', kind: 'metric', shape: 'point', what: '1초에 부탁한 횟수', budget: { category: 'ipc', warn: 120, critical: 300 } },
  { name: 'ipc.payload_kb', kind: 'metric', shape: 'point', per: ['channel'], what: '큰 답의 크기', budget: { category: 'ipc', warn: 512, critical: 2048 } },
  { name: 'storage.record.*', kind: 'span', shape: 'point', what: '기록을 읽거나 저장한 시간', budget: { category: 'storage', warn: 30, critical: 120 } },
  { name: 'index.*', kind: 'span', shape: 'point', what: '색인하거나 찾은 시간', budget: { category: 'storage', warn: 80, critical: 300 } },
];
