/** 로그인을 간직하는 곳. 암호로 잠그는 일까지 앱이 맡는다 */
export interface TokenStore {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  clear(): Promise<void>;
}
