import { describe } from 'vitest';
import { CRAWL_SCENARIOS } from '../dev/crawlScenarios';
import { runList } from './runList';

describe('시나리오 시험: 웹 모으기와 에이전트 (스토리북과 같은 목록)', () => runList(CRAWL_SCENARIOS));
