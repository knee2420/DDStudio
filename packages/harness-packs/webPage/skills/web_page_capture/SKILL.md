---
name: web-page-capture
description: 웹 페이지를 PDF로, 인터넷 없이 열리는 HTML 묶음으로, 또는 첨부 파일만 골라 작업 폴더에 보관한다. 글만 필요하면 자료로 남긴다.
tools: web.openPage, web.readPageHtml, web.actOnPage, web.savePdf, web.saveFiles, web.read
---
# 언제 쓰나
「이 페이지 PDF로 남겨 줘」, 「HTML이랑 그림 받아 줘」, 「첨부 파일 내려받아 줘」처럼 보관을 부탁할 때.

# 절차
1. **모양을 고른다.** 말한 모양이 있으면 그것으로 한다. 「보관해 줘」뿐이면 PDF로 한다. 글을 인용하거나 근거로 쓸 것이면 `web.read`로 자료에 남긴다.
2. **연다.** `web.openPage`로 연다. 쿠키 안내나 접힌 글이 내용을 가리면 `web.actOnPage`로 닫거나 펼친다. 쿠키는 꼭 필요한 것만 허락하는 쪽을 고른다.
3. **남긴다.**
   - PDF: `web.savePdf`.
   - HTML·스타일·그림: `web.saveFiles`에 urls를 비운다. 스크립트는 빠지므로 움직이는 것은 멈춘 모습으로 남는다.
   - 첨부 파일: `web.readPageHtml`로 링크를 찾아 그 주소만 urls로 준다. 부탁받은 것만 받는다.
4. **알린다.** 어디에 무엇을 두었는지, 받지 못한 것과 그 까닭, 로그인하지 않아 빠진 곳을 적는다.
