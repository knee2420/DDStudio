/** 브라우저가 로그인을 마치고 돌아오는 자리 */
export interface RedirectListener {
  readonly redirectUri: string;
  /** state가 맞는 주소가 올 때까지 기다린다. 다른 것은 흘려보낸다 */
  wait(state: string, signal: AbortSignal): Promise<URL>;
  close(): void;
}
