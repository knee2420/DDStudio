import { describe } from 'vitest';
import { RUNNING_ROLES, SCENARIOS } from '../dev/scenarios';
import { runList } from './runList';

describe('시나리오 시험: 돌리기와 멈추기 (스토리북과 같은 목록)', () => runList(SCENARIOS.filter(({ role }) => RUNNING_ROLES.includes(role))));
