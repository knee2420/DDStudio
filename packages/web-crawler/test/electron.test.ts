import { describe } from 'vitest';
import { SCENARIOS } from '../dev/scenarios';
import { runList } from './runList';

// Electron을 하나씩 띄우므로 시간이 더 걸린다
describe('앱에 든 브라우저로 하는 시험', () => runList(SCENARIOS.filter(({ electron }) => electron), 60_000));
