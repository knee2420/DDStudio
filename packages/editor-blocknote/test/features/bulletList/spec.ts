import type { Spec } from '../../../dev/spec';

const KEY_8 = '{Control>}{Shift>}8{/Shift}{/Control}';
const SHIFT_TAB = '{Shift>}{Tab}{/Shift}';

export const spec: Spec = {
  files: ['src/common/basicBlocks.ts'],
  slots: {
    addCommands: [
      { name: "updateBlock(block, { type: 'bulletListItem' })", result: '블록을 글머리 기호로 바꾼다. 명령이 아니라 편집기의 메서드다. BlockNote에는 목록이 따로 없고 항목 하나가 블록이다' },
      { name: 'nestBlock(), unnestBlock()', result: '위 항목의 하위로 넣고, 한 단계 밖으로 꺼낸다' },
      { name: 'moveBlocksUp(), moveBlocksDown()', result: '고른 블록을 위아래로 옮긴다' },
    ],
    addKeyboardShortcuts: [
      { name: 'Ctrl+Shift+8', when: '글이나 제목', result: '글머리 기호가 된다', example: ['## 글|자', KEY_8, '- 글|자'] },
      { name: 'Ctrl+Shift+8', when: '이미 글머리 기호', result: '그대로다', example: ['- 글|자', KEY_8, '- 글|자'] },
      { name: 'Ctrl+Shift+8', when: '번호 목록의 항목', result: '그 항목만 바뀐다', example: ['1. 하나\n2. 둘|\n3. 셋', KEY_8, '1. 하나\n\n- 둘|\n\n1. 셋'] },
      { name: 'Ctrl+Shift+8', when: '할 일', result: '그 항목만 바뀐다', example: ['- [ ] 하나\n- [ ] 둘|', KEY_8, '- [ ] 하나\n\n- 둘|'] },
      { name: 'Ctrl+Shift+8', when: '여러 블록을 고름', result: '첫 블록만 바뀐다. 모두 바꾸려면 선택 메뉴를 쓴다', example: ['하|나\n\n둘\n\n## 셋|', KEY_8, '- 하|나\n\n둘\n\n## 셋|'] },
      { name: 'Ctrl+Alt+0', result: '목록에서 나와 일반 글이 된다', example: ['- 하나\n- 둘|', '{Control>}{Alt>}0{/Alt}{/Control}', '- 하나\n\n둘|'] },
      { name: 'Enter', when: '글 끝', result: '아래에 새 항목이 생긴다', example: ['- 하나|\n- 둘', '{Enter}', '- 하나\n- |\n- 둘'] },
      { name: 'Enter', when: '글 중간', result: '커서 뒤의 글이 새 항목이 된다', example: ['- 하나|둘', '{Enter}', '- 하나\n- |둘'] },
      { name: 'Enter', when: '하위 항목이 있음', result: '하위 항목은 새 항목을 따라간다', example: ['- 하나|둘\n  - 아래', '{Enter}', '- 하나\n- |둘\n  - 아래'] },
      { name: 'Enter', when: '글 맨 앞', result: '위에 빈 항목이 생긴다', example: ['- |하나', '{Enter}', '- \n- |하나'] },
      { name: 'Enter', when: '빈 항목', result: '일반 글이 된다', example: ['- 하나\n- |', '{Enter}', '- 하나\n\n|'] },
      { name: 'Enter', when: '빈 항목, 하위 항목이 있음', result: '일반 글이 되고 하위 항목은 목록으로 남는다', example: ['- 하나\n- |\n  - 아래', '{Enter}', '- 하나\n\n|\n\n- 아래'] },
      { name: 'Enter', when: '안쪽의 빈 항목', result: '안쪽에 남은 채 일반 글이 된다', example: ['- 하나\n  - 아래|', '{Enter}{Enter}', '- 하나\n  - 아래\n\n  |'] },
      { name: 'Shift+Enter', result: '항목 안에서 줄을 바꾼다', example: ['- 하나|둘', '{Shift>}{Enter}{/Shift}', '- 하나  \n|둘'] },
      { name: 'Backspace', when: '글 맨 앞', result: '글은 두고 일반 글이 된다', example: ['- 하나\n- |둘\n- 셋', '{Backspace}', '- 하나\n\n|둘\n\n- 셋'] },
      { name: 'Backspace', when: '글 맨 앞에서 두 번', result: '위 항목 끝에 붙는다', example: ['- 하나\n- |둘', '{Backspace}{Backspace}', '- 하나|둘'] },
      { name: 'Backspace', when: '안쪽 항목의 맨 앞', result: '안쪽에 남은 채 일반 글이 된다', example: ['- 하나\n  - |아래', '{Backspace}', '- 하나\n\n  |아래'] },
      { name: 'Backspace', when: '안쪽 항목의 맨 앞에서 두 번', result: '위의 글 끝에 붙는다', example: ['- 하나\n  - 가\n  - |나', '{Backspace}{Backspace}', '- 하나\n  - 가|나'] },
      { name: 'Backspace', when: '방금 `- `로 바뀐 직후', result: '친 글자로 되돌린다', example: ['|', '- {Backspace}', '\\- |'] },
      { name: 'Delete', when: '글 끝, 다음이 항목', result: '다음 항목의 글이 붙고 그 하위는 한 단계 나온다', example: ['- 하나|\n- 둘\n  - 아래', '{Delete}', '- 하나|둘\n- 아래'] },
      { name: 'Delete', when: '글 끝, 하위 항목이 있음', result: '첫 하위 항목의 글이 붙고 그 아래는 한 단계 나온다', example: ['- 하나|\n  - 가\n    - 깊\n  - 나', '{Delete}', '- 하나|가\n  - 깊\n  - 나'] },
      { name: 'Delete', when: '글 끝, 다음이 글', result: '다음 글이 이어 붙는다', example: ['- 하나|\n\n뒤', '{Delete}', '- 하나|뒤'] },
      { name: 'Delete', when: '글 끝, 다음이 구분선', result: '구분선을 지운다', example: ['- 하나|\n\n---\n\n뒤', '{Delete}', '- 하나|\n\n뒤'] },
      { name: 'Tab', result: '위 항목의 하위가 된다', example: ['- 하나\n- 둘|', '{Tab}', '- 하나\n  - 둘|'] },
      { name: 'Tab', when: '첫 항목', result: '그대로다', example: ['- 하나|\n- 둘', '{Tab}', '- 하나|\n- 둘'] },
      { name: 'Tab', when: '글자를 골라 선택 메뉴가 떠 있음', result: '항목은 그대로고 초점이 메뉴로 간다. 들여 쓰려면 메뉴의 단추를 누른다', example: ['- 하나\n- |둘\n- 셋|', '{Tab}', '- 하나\n- |둘\n- 셋|'] },
      { name: 'Shift+Tab', result: '한 단계 나오고 아래 형제는 하위가 된다', example: ['- 하나\n  - 둘|\n  - 셋', SHIFT_TAB, '- 하나\n- 둘|\n  - 셋'] },
      { name: 'Shift+Tab', when: '맨 바깥 항목', result: '그대로다', example: ['- 하나|\n- 둘', SHIFT_TAB, '- 하나|\n- 둘'] },
      { name: 'Ctrl+Shift+↑', result: '하위 항목째 위로 옮긴다', example: ['- 하나\n- 둘|\n  - 아래', '{Control>}{Shift>}{ArrowUp}{/Shift}{/Control}', '- 둘|\n  - 아래\n- 하나'] },
      { name: 'Ctrl+Shift+↓', when: '안쪽 목록의 끝', result: '상위 항목 밖으로 나간다', example: ['- 하나\n  - 둘|\n- 셋', '{Control>}{Shift>}{ArrowDown}{/Shift}{/Control}', '- 하나\n- 둘|\n- 셋'] },
    ],
    addInputRules: [
      { name: '- + 띄어쓰기', when: '빈 블록이나 글 맨 앞', result: '글머리 기호가 된다', example: ['|글자', '- ', '- |글자'] },
      { name: '+ + 띄어쓰기', result: '글머리 기호가 된다', example: ['|글자', '+ ', '- |글자'] },
      { name: '* + 띄어쓰기', result: '글머리 기호가 된다', example: ['|글자', '* ', '- |글자'] },
      { name: '- + 띄어쓰기', when: '위에 글머리 기호 목록이 있음', result: '그 목록에 이어진다', example: ['- 하나\n\n|둘', '- ', '- 하나\n- |둘'] },
      { name: '- + 띄어쓰기', when: '번호 목록의 항목', result: '그 항목만 바뀐다', example: ['1. 하나\n2. |둘', '- ', '1. 하나\n\n- |둘'] },
      { name: '- + 띄어쓰기', when: '제목', result: '글자 그대로다', example: ['## |글자', '- ', '## - |글자'] },
    ],
    addDecorations: [{ name: '안내 글자', when: '비어 있음', result: '"목록"을 흐리게 보여 준다' }],
    renderMarkdown: [
      { name: '- 글자', result: '+와 *로 적힌 목록도 -로 저장한다' },
      { name: '두 칸 들여 쓰기', when: '하위 항목', result: '한 단계마다 두 칸' },
      { name: '글자색, 배경색, 글 맞춤', result: 'BlockNote의 블록 공통 속성', missing: 'Markdown에 적을 표기가 없어서 저장하면 사라진다' },
    ],
    menus: [
      { name: '/ 메뉴', when: '빈 블록이나 글 맨 앞', result: '그 블록이 글머리 기호로 바뀐다', example: ['|글자', '/글머리{Enter}', '- |글자'] },
      { name: '/ 메뉴', when: '항목의 글 뒤', result: '아래에 새 항목이 생긴다', example: ['- 하나|\n- 둘', ' /글머리{Enter}', '- 하나 \n- |\n- 둘'] },
      { name: '선택 메뉴', result: '글자를 고르면 서식과 블록 전환' },
    ],
    blockHandle: [
      { name: '+', when: '빈 블록', result: '그 자리에서 / 메뉴가 열린다' },
      { name: '+', when: '글이 있는 블록', result: '아래에 일반 글이 생기고 / 메뉴가 열린다' },
      { name: '⋮⋮', when: '누름', result: '삭제, 색깔. 끝에 우리 항목(Marker 달기, 동기화 블록으로 복사)을 더했다' },
      { name: '⋮⋮', when: '끎', result: '하위 블록째 옮겨진다. 여러 블록을 골랐으면 함께 옮겨진다' },
    ],
    css: [{ name: '모양', result: 'BlockNote의 기본 그대로다. 색과 글꼴만 우리 토큰에 잇는다 (theme.css)' }],
  },
};
