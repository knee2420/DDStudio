/** 도움말의 한 꼭지. 기능이 자기 쓰는 법을 등록한다. 단축키와 명령은 도움말이 스스로 모은다 */
export interface HelpTopic {
  id: string;
  title: string;
  order: number;
  lines: readonly string[];
}
const topics = new Map<string, HelpTopic>();
export function registerHelpTopic(topic: HelpTopic): void {
  if (topics.has(topic.id)) throw new Error(`이미 있는 도움말입니다: ${topic.id}`);
  topics.set(topic.id, topic);
}
export const getHelpTopics = (): readonly HelpTopic[] => [...topics.values()].sort((a, b) => a.order - b.order);
