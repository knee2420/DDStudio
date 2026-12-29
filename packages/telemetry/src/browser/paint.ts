/** 지금까지 바꾼 것이 화면에 그려질 때까지 기다린다. 「글이 보일 때까지」를 잴 때 쓴다. 창이 숨어 그리지 않으면 기다리지 않는다 */
export function untilPainted(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, document.hidden ? 0 : 1000);
    requestAnimationFrame(() => {
      // 그리기 직전이다. 다음 차례가 오면 그린 뒤다
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        clearTimeout(timer);
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
  });
}
