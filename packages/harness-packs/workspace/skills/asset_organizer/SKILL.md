---
name: asset-organizer
description: 웹 분석 캡처·첨부 이미지·관련 자료를 작업 폴더 내 지정 폴더 또는 문서 첨부 위치에 정리해 보관하고, Markdown(.md)·Outline(.outline) 문서에 임베드로 연결한다.
tools: files.find, workspace.viewImage, workspace.createFolder, workspace.move, workspace.saveImage
---
# 언제 쓰나
「방금 캡처한 화면들을 특정 폴더에 모아 줘」, 「조사 자료와 그림을 폴더별로 정리하고 문서에 끼워 넣어 줘」, 「이 첨부 파일들 링크 깨지지 않게 옮겨 줘」처럼 작업 폴더의 자산 구조를 잡고 이미지를 문서에 연결할 때.

# 절차
1. **구조와 그림을 확인한다.**
   - `files.find(how: "folder")`로 대상 폴더·기존 이미지·문서를 살핀다.
   - 이전 대화의 캡처(`imageId`) 중 어느 화면인지 불확실하거나 작업 폴더에 이미 있는 그림(`uri`)의 내용을 알아야 할 때는 `workspace.viewImage`로 먼저 눈으로 확인해 골라낸다.
2. **둘 곳을 정한다.**
   - 사용자가 특정 폴더(예: `스크랩/리서치`, `이미지`)를 지정했으면 `workspace.createFolder`로 자리를 마련한다.
   - 지정이 없으면 대상 문서의 첨부 설정 위치를 기본으로 쓴다.
3. **자산을 옮기거나 내보낸다.**
   - 앱 내부 캡처(`imageId`)는 `workspace.saveImage`로 의미 있는 파일명(예: `01-hero-desktop.png`)으로 저장해 작업 폴더 `uri`와 임베드 표기를 받는다.
   - 기존 파일 배치를 바꿀 때는 `workspace.move`로 옮겨 링크가 유지되게 한다.
4. **문서에 잇는다.**
   - `.md`는 `document.applyBlocks`로 돌려받은 `markdown`을 그대로 넣는다. 너비가 필요하면 같은 경로로 `![설명|너비](경로)`를 쓴다.
   - `.outline`은 `document.applyNodes`로 돌려받은 `outline`을 그대로 넣는다.
5. **결과를 보고한다.** 만든 폴더, 저장·이동한 파일 경로, 연결한 문서를 한눈에 적는다.
