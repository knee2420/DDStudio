// react-devtools-core는 타입을 제공하지 않아서, 여기서 쓰는 두 함수만 적는다.
declare module 'react-devtools-core' {
  export function initialize(): void;
  export function connectToDevTools(): void;
}
