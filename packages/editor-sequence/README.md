# editor-sequence

시퀀스 다이어그램을 손으로 고치는 그림판. 원본은 보통 아웃라인이라 그림과 글, 어느 쪽에서 고쳐도 같은 파일이다.

```
세로줄
  사람
  화면
순서
  사람 → 화면 : 보내기 `command.agent.send`
  [실험]
    화면 → 사람 : 답하기
  화살표가 아닌 줄은 메모
```

- 노드의 메모(note)는 단계의 메모가 된다.
- 묶음을 완료로 표시하면 「빼고 보기」다. 내용은 파일에 남는다.
- 「버전 남기기」는 그때의 모습을 맨 위 `history`에 통째로 베껴 둔다. 앞 버전과 달라진 곳은 `id`로 견주어 저절로 보이고, 하나씩 수락하거나 거절한다.

## 쓰기

```tsx
import { SequenceEditor } from 'editor-sequence/react';

<SequenceEditor port={port} names={['command.agent.send']} />;
```

`port`(`SequencePort`)는 앱이 아웃라인 문서에 이어 준다. `review`(`ReviewPort`)는 버전 견주기와 수락·거절을 `version-control`에 이어 준다. 없으면 지난 버전을 보기만 한다. 이 패키지는 둘 다 직접 부르지 않는다. 잇는 예는 `test/support.ts`와 `apps/toolbox/src/review.ts`에 있다.
