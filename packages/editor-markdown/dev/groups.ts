/**
 * 왼쪽 목록의 묶음. "DDStudio 에디터 기능" 아웃라인의 묶음과 이름, 순서가 같다.
 * 페이지가 하나도 없는 묶음은 목록에 나오지 않는다.
 */
export const GROUPS = [
  { id: 'start', title: '시작하기', description: '편집기의 바탕과 쓰는 법입니다.' },
  { id: 'text', title: '텍스트', description: '글자에 입히는 서식입니다.' },
  { id: 'block', title: '블록', description: '문단, 제목, 인용처럼 글을 이루는 덩어리입니다.' },
  { id: 'list', title: '목록', description: '항목을 나열하고 단계를 나눕니다.' },
  { id: 'table', title: '표', description: '행과 열로 내용을 정리합니다.' },
  { id: 'media', title: '미디어', description: '이미지, 동영상, 파일, 웹 페이지를 넣습니다.' },
  { id: 'reference', title: '참조', description: '다른 문서, 사람, 날짜를 가리킵니다.' },
  { id: 'menu', title: '메뉴', description: '편집하면서 부르는 메뉴와 버튼입니다.' },
  { id: 'marker', title: 'Marker', description: '글자나 블록을 가리켜 번호와 설명을 답니다. 종류마다 색과 쓰임이 다릅니다.' },
  { id: 'selection', title: '선택과 이동', description: '블록을 고르고 옮기고, 내용을 찾고 되돌립니다.' },
  { id: 'review', title: '검토', description: '고칠 점을 제안하고 확인합니다.' },
  { id: 'page', title: '페이지 화면', description: '편집기 둘레에 놓는 화면입니다.' },
] as const;

export type GroupId = (typeof GROUPS)[number]['id'];
