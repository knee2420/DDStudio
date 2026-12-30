import { describe } from 'vitest';
import { SCENARIOS } from '../dev/scenarios';
import { runList } from './runList';

describe('시나리오 시험 (스토리북과 같은 목록)', () => runList(SCENARIOS.filter(({ electron }) => !electron)));
