import robotsParser from 'robots-parser';

export interface RobotsRules {
  allows: (url: string) => boolean;
  gapMs: number;
  sitemaps: string[];
}
export const ALLOW_ALL: RobotsRules = { allows: () => true, gapMs: 0, sitemaps: [] };
/** 규칙이 이보다 길어도 앞부분만 본다 (RFC 9309) */
const MAX_CHARS = 500 * 1024;

export function readRobots(url: string, text: string, agentName: string): RobotsRules {
  const robots = robotsParser(url, text.slice(0, MAX_CHARS));
  return { allows: (address) => robots.isAllowed(address, agentName) ?? true, gapMs: (robots.getCrawlDelay(agentName) ?? 0) * 1_000, sitemaps: robots.getSitemaps() };
}
