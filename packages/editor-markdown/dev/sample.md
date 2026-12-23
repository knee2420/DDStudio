---
title: DDStudio 에디터 # 주석도 남는다
tags: [에디터, 체험]
done: false
date: 2026-12-22
---

# DDStudio 에디터

이 페이지가 그대로 에디터입니다. 아무 곳이나 눌러 고치고, 빈 줄에서 `/`를 쳐 보세요.

:::toc :::

## 텍스트

**굵게**, *기울임*, <u>밑줄</u>, ~~취소선~~, `인라인 코드`, [링크](https://example.com), ***굵게와 기울임***을 함께 쓸 수 있습니다.

이 문장의 글자를 골라 보세요. 위에 메뉴가 뜹니다.

문장 속 수식 $E = mc^2$은 누르면 고칩니다.

한 문단 안에서  
줄만 바꿀 수도 있습니다.

## 블록

### 제목 3

#### 제목 4

> 인용입니다.
>
> 여러 문단을 담을 수 있습니다.

---

:::callout {type="note"}

참고할 내용

:::

:::callout {type="tip" title="제목도 쓸 수 있습니다"}

첫 문단

- 안에 목록도 들어갑니다

:::

:::callout {type="warning" title="주의"}

왼쪽 위에서 종류를 바꿔 보세요.

:::

```ts
// 왼쪽 위에서 언어를 고르고, 오른쪽 위에서 복사합니다.
export function greet(name: string): string {
  return `안녕하세요, ${name}님`;
}
```

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$

```mermaid
flowchart LR
  A[기획] --> B{검토}
  B -->|통과| C[출시]
  B -->|보완| A
```

:::columns

:::column

**왼쪽 열**

열 사이를 끌면 너비가 바뀝니다.

:::

:::column

**오른쪽 열**

- 목록도 들어갑니다
- 블록을 다른 블록의 오른쪽 끝에 끌어 놓아도 열이 됩니다

:::

:::

:::tabs

:::tab {title="Windows"}

설치 파일을 엽니다.

:::

:::tab {title="macOS"}

앱을 응용 프로그램 폴더로 끌어 놓습니다.

:::

:::

각주는 이렇게 답니다[^1].

[^1]: 각주의 내용은 여기에 씁니다.

편집기가 다루지 않는 HTML은 원문을 지킵니다. <kbd>Ctrl</kbd>

<details>
<summary>HTML</summary>
내용
</details>

## 목록

- 글머리 기호
  - `Tab`으로 들여쓰기
- 둘째 항목

1. 번호 매기기
2. 둘째 항목

- [ ] 할 일
- [x] 끝난 일
  - [ ] 안쪽 할 일

## 표

| 이름 | 가운데 | 오른쪽 |
| --- | :-: | --: |
| 사과 | **3** | 1,200 |
| 배 | 5 | 2,000 |

헤더 열, 셀 병합, 셀 색은 HTML 표로 저장됩니다.

<table>
<tr>
<th colspan="2">

합친 셀

</th>
</tr>
<tr>
<th scope="row">

헤더 열

</th>
<td data-color="yellow">

노란 셀

</td>
</tr>
</table>

## 미디어

이미지를 누르면 대체 텍스트를 고치고 자를 수 있습니다.

![산 위로 해가 뜬 그림](그림.png)

문장 안에도 ![산](그림.png) 들어갑니다.

:::youtube {src="https://www.youtube.com/watch?v=aqz-KE-bpKQ" width="640" height="480" start="0"} :::

아래 동영상은 실제 파일이 없어서 빈 재생 화면이 나옵니다.

:::video {src="영상.mp4"} :::

:::audio {src="소리.wav" controls preload="metadata"} :::

:::pdf {src="보고서.pdf"} :::

:::bookmark {url="https://example.com" title="예제 사이트" description="북마크는 웹 페이지를 카드로 보여 줍니다."} :::

:::embed {url="https://example.com"} :::

## 참조

[wikilink target="여행 계획"]을 누르면 그 문서가 열립니다. [wikilink target="여행 계획" heading="준비물"]처럼 제목을, [wikilink target="회의록" label="지난 회의"]처럼 보일 글자를 정할 수 있습니다.

[@ id="hong" label="홍길동"]에게 [date date="2026-12-23" time="09:00"]까지 묻고, 자료는 [@ id="research" label="조사 에이전트"]에게 맡깁니다. [tag name="여행/일본"]

아래는 다른 문서를 통째로 넣은 것입니다.

:::documentEmbed {target="인물 소개"} :::

아래는 동기화 블록입니다. 여기서 고치면 "여행 계획"의 원본도 바뀝니다.

:::syncedBlock {target="여행 계획" block="plan"} :::

아래는 다른 문서에 넣을 수 있는 원본입니다. 블록의 `⋮⋮` 메뉴에서 "동기화 블록으로 복사"를 누르면 만들어집니다.

:::syncedSource {#sample}

이 문장을 다른 문서에서도 보고 고칩니다.

:::

## 메뉴와 이동

이 줄에 마우스를 올려 보세요. 왼쪽의 `+`는 블록을 추가하고, `⋮⋮`는 끌면 옮기고 누르면 메뉴가 열립니다.

- `Esc`: 블록 고르기, 이어서 `Shift+↓`로 더 고르기. 이 항목에서 시작해 목록 아래 문단까지 이어집니다
- `Ctrl+D`: 복제
- `Ctrl+Shift+↑`, `Ctrl+Shift+↓`: 이동
- `Ctrl+F`: 찾기, `Ctrl+H`: 바꾸기
- 다른 웹 페이지의 글을 복사해 붙여 넣어 보세요

## 검토

글을 {--지우고--}{++고치고++} 싶을 때 제안으로 남깁니다. 제안에 커서를 두면 수락과 거절 버튼이 뜹니다.

번호와 테두리는 Marker입니다. 글자를 고르거나 블록의 `⋮⋮`를 눌러 "Marker 달기"로 달고, 번호를 눌러 고치거나 뗍니다.

오른쪽 위의 "제안 모드"를 켜면 고치는 것이 모두 제안이 됩니다.

"에이전트 부르기"를 누르면 에이전트가 이 문서 끝에 함께 글을 씁니다. 그동안 다른 곳을 고쳐도 됩니다.
