/** 모델 쪽과 오간 것 하나. 줄이거나 고치지 않은 원문이다 */
export interface Exchange {
  /** sent는 우리가 보낸 것, received는 돌아온 것 */
  direction: 'sent' | 'received';
  /**
   * 어디로 오갔나. http는 모델 서버, acp는 다른 에이전트 프로그램, mcp는 그 프로그램이 우리 도구를 부르는 길.
   * adk는 ADK에 넘긴 것과 ADK가 돌려준 것이다. ADK는 그 바깥을 보여 주지 않는다
   */
  channel: 'http' | 'adk' | 'acp' | 'mcp';
  name: string;
  body: unknown;
}
/** 문서의 글이 그대로 들어 있다. 받는 쪽은 그 자리에서 베껴야 한다. 뒤에 이어 쓰는 값이 섞여 있다 */
export type OnExchange = (exchange: Exchange) => void;
