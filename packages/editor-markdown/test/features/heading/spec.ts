import type { Spec, SpecRow } from '../../../dev/spec';

const LEVELS = [1, 2, 3, 4, 5, 6];

export const spec: Spec = {
  files: ['src/common/Heading.ts', 'src/common/blockBackspace.ts', 'src/common/blockDelete.ts', 'src/browser/placeholder.ts', 'src/browser/heading.css'],
  slots: {
    addOptions: [{ name: 'levels', result: '1~6. / 메뉴와 블록 전환에는 1~4만 나온다' }],
    addCommands: [
      { name: 'setHeading({ level })', result: '고른 블록을 제목으로 바꾼다. 목록 항목이면 목록에서 꺼낸다' },
      { name: 'toggleHeading({ level })', result: '이미 그 제목이면 일반 글로 되돌린다' },
      { name: 'setParagraph()', result: '일반 글로 되돌린다' },
      { name: 'splitHeading()', result: '줄을 나눈다. 커서 뒤의 글은 일반 글이 된다' },
      { name: 'joinNextBlock()', result: '글 끝에서 다음 블록의 글을 이어 붙인다' },
    ],
    addKeyboardShortcuts: [
      ...LEVELS.map(
        (level): SpecRow => ({
          name: `Ctrl+Alt+${level}`,
          when: level === 1 ? '글이나 다른 제목' : undefined,
          result: `제목 ${level}이 된다`,
          example: ['글|자', `{Control>}{Alt>}${level}{/Alt}{/Control}`, `${'#'.repeat(level)} 글|자`],
        }),
      ),
      { name: 'Ctrl+Alt+2', when: '이미 제목 2', result: '그대로다', example: ['## 글|자', '{Control>}{Alt>}2{/Alt}{/Control}', '## 글|자'] },
      { name: 'Ctrl+Alt+2', when: '목록 항목', result: '목록에서 나와 제목이 된다', example: ['- 하나\n- 둘|\n- 셋', '{Control>}{Alt>}2{/Alt}{/Control}', '- 하나\n\n## 둘|\n\n- 셋'] },
      { name: 'Ctrl+Alt+0', result: '일반 글이 된다', example: ['## 글|자', '{Control>}{Alt>}0{/Alt}{/Control}', '글|자'] },
      { name: 'Enter', when: '글 끝', result: '아래에 일반 글이 생긴다', example: ['## 제목|', '{Enter}', '## 제목\n\n|'] },
      { name: 'Enter', when: '글 중간', result: '커서 뒤의 글이 일반 글로 내려간다', example: ['## 제목|글', '{Enter}', '## 제목\n\n|글'] },
      { name: 'Enter', when: '글 맨 앞', result: '위에 빈 줄이 생기고 제목은 그대로다', example: ['앞\n\n## |제목', '{Enter}', '앞\n\n\n\n## |제목'] },
      { name: 'Enter', when: '글자를 골랐을 때', result: '고른 글자를 지우고 나눈다', example: ['## 제|목|글', '{Enter}', '## 제\n\n|글'] },
      {
        name: 'Enter',
        when: '빈 제목',
        result: '그 자리에서 일반 글이 된다',
        example: ['앞\n\n## |\n\n뒤', '{Enter}', '앞\n\n|\n\n뒤'],
        differs: '제목은 남고 아래에 일반 글이 생긴다. 노션을 따랐다',
      },
      { name: 'Shift+Enter', result: '제목 안에서 줄을 바꾼다', example: ['## 제목|글', '{Shift>}{Enter}{/Shift}', '## 제목<br>|글'] },
      { name: 'Backspace', when: '글 맨 앞', result: '글은 두고 일반 글이 된다', example: ['앞\n\n## |제목', '{Backspace}', '앞\n\n|제목'] },
      { name: 'Backspace', when: '글 맨 앞에서 두 번', result: '윗글 끝에 붙는다', example: ['앞\n\n## |제목', '{Backspace}{Backspace}', '앞|제목'] },
      { name: 'Backspace', when: '방금 `## `로 바뀐 직후', result: '친 글자로 되돌린다', example: ['|', '## {Backspace}', '\\## |'] },
      { name: 'Delete', when: '글 끝, 다음이 글', result: '다음 글이 이어 붙는다', example: ['## 제목|\n\n뒤', '{Delete}', '## 제목|뒤'] },
      { name: 'Delete', when: '글 끝, 다음이 목록', result: '첫 항목의 글이 이어 붙는다', example: ['## 제목|\n\n- 하나\n  - 아래\n- 둘', '{Delete}', '## 제목|하나\n\n- 아래\n- 둘'] },
      { name: 'Delete', when: '글 끝, 다음이 구분선', result: '구분선을 지운다', example: ['## 제목|\n\n---\n\n뒤', '{Delete}', '## 제목|\n\n뒤'] },
      { name: 'Delete', when: '글 끝, 다음이 이미지', result: '이미지를 지운다', example: ['## 제목|\n\n![](a.png)\n\n뒤', '{Delete}', '## 제목|\n\n뒤'] },
      { name: 'Delete', when: '글 끝, 다음이 코드', result: '합치지 않는다', example: ['## 제목|\n\n```\n코드\n```', '{Delete}', '## 제목|\n\n```\n코드\n```'] },
      { name: 'Tab', when: '글 맨 앞, 위가 목록', result: '위 항목의 하위로 들어간다', example: ['- 하나\n\n## |제목', '{Tab}', '- 하나\n  ## |제목'] },
      { name: 'Tab', when: '그 밖', result: '아무 일도 없다', missing: '목록이 아닌 블록을 들여 쓰는 Markdown 표기가 없다' },
    ],
    addInputRules: [
      { name: '# ~ ###### + 띄어쓰기', when: '빈 블록이나 글 맨 앞', result: '그 단계의 제목이 된다', example: ['|글자', '### ', '### |글자'] },
      { name: '# ~ ###### + 띄어쓰기', when: '다른 제목', result: '단계가 바뀐다', example: ['## |글자', '# ', '# |글자'] },
      { name: '# ~ ###### + 띄어쓰기', when: '목록 항목', result: '목록에서 나와 제목이 된다', example: ['- 하나\n- |둘', '## ', '- 하나\n\n## |둘'] },
      { name: '# ~ ######만', when: '띄어쓰기 전', result: '글자 그대로다', example: ['|', '##', '##|'] },
    ],
    addDecorations: [
      { name: '안내 글자', when: '비어 있음. 커서가 없어도', result: '"제목 1"처럼 단계를 흐리게 보여 준다' },
      { name: '안내 글자', when: '읽기 전용', result: '보이지 않는다' },
    ],
    renderMarkdown: [
      { name: '# 글자', result: '단계만큼 #을 적는다' },
      { name: '# 글자 \\#', when: '글이 #으로 끝남', result: '닫는 표기로 읽히지 않게 막는다' },
      { name: '<br>', when: '제목 안의 줄 바꿈', result: '제목은 한 줄이어야 해서 <br>로 적는다' },
      { name: '빈 제목', result: '저장하면 빈 줄이 되고 다시 열면 제목이 아니다', missing: 'Tiptap이 빈 제목을 빈 글로 적는다' },
      { name: '접는 제목', result: 'BlockNote의 접는 제목 1~3', missing: '저장 표기를 정하지 않았다' },
      { name: '글자색, 배경색, 글 맞춤', result: 'BlockNote의 블록 공통 속성', missing: '저장 표기를 정하지 않았다' },
    ],
    menus: [
      { name: '/ 메뉴', when: '빈 블록이나 글 맨 앞', result: '그 블록이 제목으로 바뀐다', example: ['|글자', '/제목 2{Enter}', '## |글자'] },
      { name: '/ 메뉴', when: '글 뒤', result: '글은 두고 아래에 빈 제목이 생긴다', example: ['글자|', ' /제목 2{Enter}', '글자 \n\n## |'] },
      { name: '블록 메뉴', result: '⋮⋮를 누르면 다른 블록으로 전환, 복제, 이동, 삭제' },
      { name: '선택 메뉴', result: '글자를 고르면 서식과 블록 전환' },
    ],
    blockHandle: [
      { name: '+', when: '빈 제목', result: '그 제목에서 / 메뉴가 열린다' },
      { name: '+', when: '글이 있는 제목', result: '아래에 일반 글이 생기고 / 메뉴가 열린다' },
      { name: '⋮⋮', when: '누름', result: '블록 메뉴가 열린다' },
      { name: '⋮⋮', when: '끎', result: '제목 한 줄만 옮겨진다. 여러 블록을 골랐으면 함께 옮겨진다' },
    ],
    css: [
      { name: '기본', result: '단계마다 크기가 다르고, 위 간격이 아래보다 넓다' },
      { name: '문서 첫 줄', result: '위 간격이 없다' },
      { name: '비어 있음', result: '--dd-placeholder 색의 안내 글자. 높이는 글이 있을 때와 같다' },
      { name: '마우스를 올림', result: '첫 줄 가운데 높이에 + ⋮⋮가 가로로 놓인다' },
      { name: '블록을 고름', result: '모든 블록이 같은 바탕색을 쓴다 (blockSelecting.css)' },
    ],
  },
};
