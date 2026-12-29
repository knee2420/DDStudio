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
  { name: 'process.private', kind: 'metric', shape: 'point', per: ['process_type', 'pid'], what: '프로세스가 혼자 쓰는 메모리' },
  { name: 'process.private_total', kind: 'metric', shape: 'point', what: '앱만 쓰는 메모리를 모두 더한 것. 다른 앱과 견줄 때는 이것으로' },
  { name: 'files.watch_burst', kind: 'metric', shape: 'count', what: '2초 동안 바뀐 파일의 수' },
  { name: 'ipc.rate', kind: 'metric', shape: 'point', what: '1초에 부탁한 횟수', budget: { category: 'ipc', warn: 120, critical: 300 } },
  { name: 'ipc.payload_kb', kind: 'metric', shape: 'point', per: ['channel'], what: '큰 답의 크기', budget: { category: 'ipc', warn: 512, critical: 2048 } },
  { name: 'storage.record.*', kind: 'span', shape: 'point', what: '기록을 읽거나 저장한 시간', budget: { category: 'storage', warn: 30, critical: 120 } },
  { name: 'index.*', kind: 'span', shape: 'point', what: '색인하거나 찾은 시간', budget: { category: 'storage', warn: 80, critical: 300 } },
];
