import { createBirpc } from 'birpc';

const app = createBirpc(
  {
    async summarize(name) {
      // 일하는 도중에 앱의 함수를 거꾸로 부른다
      const allowed = await app.askPermission(`${name}을 읽어도 될까요?`);
      return allowed ? `${name} 요약 완료` : '거절됨';
    },
  },
  { post: (data) => process.send(data), on: (receive) => process.on('message', receive) },
);
process.once('disconnect', () => process.exit(0));
