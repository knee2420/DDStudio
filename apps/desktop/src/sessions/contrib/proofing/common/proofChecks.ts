import { registerProofCheck } from './checks';

registerProofCheck({
  id: 'claims', title: '주장과 근거', detail: '근거 없이 단정하거나, 근거보다 크게 말한 곳', order: 1,
  criteria: '근거 없이 단정한 주장, 근거보다 넓게 말한 결론, 서로 어긋나는 주장과 숫자를 찾는다. 고친 글은 근거만큼만 말하도록 낮춘다.',
});
registerProofCheck({
  id: 'review', title: '논리와 구성', detail: '동료가 심사하듯, 빠진 단계와 답하지 않은 물음', order: 2,
  criteria: '동료가 심사하듯 읽는다. 건너뛴 단계, 정의하지 않고 쓴 말, 답하지 않은 반론, 앞뒤가 이어지지 않는 곳을 찾는다. 새 내용이 있어야 고칠 수 있으면 fix는 null이다.',
});
registerProofCheck({
  id: 'sources', title: '출처', detail: '인용이 빠졌거나, 오래되었거나, 말과 맞지 않는 곳', order: 3, needsCitations: true,
  criteria: '남의 연구나 숫자를 말하면서 인용이 없는 곳, 인용한 자료의 제목과 연도로 보아 말과 맞지 않거나 너무 오래된 곳을 찾는다. 새 출처는 지어내지 않으므로 fix는 대개 null이다.',
});
registerProofCheck({
  id: 'voice', title: '말투', detail: '문체와 용어가 고르지 않은 곳', order: 4,
  criteria: '존댓말과 평어가 섞인 곳, 같은 것을 다른 말로 부른 곳, 앞에 적힌 용어와 쓰는 기준에 어긋난 곳을 찾아 글의 다수에 맞춘다.',
});
registerProofCheck({
  id: 'spelling', title: '맞춤법과 문장', detail: '틀린 글자, 띄어쓰기, 너무 긴 문장', order: 5,
  criteria: '맞춤법, 띄어쓰기, 조사, 호응이 틀린 곳과 뜻을 알기 어려운 긴 문장을 찾는다. quote는 고칠 만큼만 짧게 따온다.',
});
