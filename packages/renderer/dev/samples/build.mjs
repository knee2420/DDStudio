// 시험용 PDF를 다시 만든다: node dev/samples/build.mjs
// 글꼴은 Noto Sans KR(OFL)이 깔려 있어야 하고, 쓰인 글자만 PDF에 들어간다. 내용은 모두 지어낸 것이다.
import { createLocalEngine } from '@embedpdf/engine';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const here = import.meta.dirname;
const style = `<style>
  @page { size: 595px 842px; margin: 64px 60px; }
  body { font: 13px/1.75 'Noto Sans KR'; color: #1c2430; margin: 0; }
  h1 { font-size: 26px; line-height: 1.35; margin: 0 0 6px; } h2 { font-size: 18px; margin: 26px 0 8px; } h3 { font-size: 14px; margin: 18px 0 4px; }
  .new { break-before: page; } .sub { color: #5b6675; } p { margin: 0 0 11px; }
  table { border-collapse: collapse; width: 100%; margin: 10px 0 14px; font-size: 12px; } th, td { border: 1px solid #c8d0da; padding: 6px 9px; text-align: left; } th { background: #eef2f6; } td.n { text-align: right; }
  .row { display: flex; align-items: center; height: 40px; border-bottom: 1px solid #dfe4ea; } .row b { width: 130px; }
</style>`;
const page = (title, body) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${title}</title>${style}</head><body>${body}</body></html>`;

const bar = (label, value, y) => `<text x="0" y="${y + 13}" font-size="11">${label}</text><rect x="90" y="${y}" width="${value * 5}" height="18" fill="#2f7d6b"/><text x="${98 + value * 5}" y="${y + 13}" font-size="11">${value}%</text>`;
const report = page('소형 사무실 커피 구독 시장 조사', `
<h1>소형 사무실 커피 구독 시장 조사</h1><p class="sub">시험용 가상 자료 · 2026년 12월</p>
<h2>1. 요약</h2>
<p>직원 5~30명 규모의 사무실 420곳을 조사한 결과, 커피 구독을 이용하는 곳은 전체의 38%였다. 2년 전 같은 조사의 21%보다 크게 늘었다.</p>
<p>구독을 시작한 가장 큰 이유는 비용이 아니라 관리 부담이었다. 응답자의 61%가 원두 주문과 기계 청소를 맡길 수 있다는 점을 첫 번째 이유로 꼽았다.</p>
<p>반면 해지 이유는 가격 인상에 몰렸다. 해지한 사무실의 절반 이상이 1년 안에 두 번 넘는 가격 인상을 겪었다고 답했다.</p>
<h3>조사 방법</h3><p>2026년 9월부터 10월까지 전화와 온라인 설문을 함께 진행했다. 표본 오차는 95% 신뢰 수준에서 ±4.8%p이다.</p>
<h2 class="new">2. 시장 규모</h2>
<p>2026년 소형 사무실 커피 구독 시장은 1,240억 원으로 추정된다. 연평균 성장률은 17.5%이며, 지금 추세가 이어지면 2028년에는 1,710억 원에 이를 것으로 보인다.</p>
<table><thead><tr><th>연도</th><th>시장 규모(억 원)</th><th>이용 사무실(곳)</th><th>월평균 요금(원)</th></tr></thead><tbody>
<tr><td>2024</td><td class="n">898</td><td class="n">41,200</td><td class="n">182,000</td></tr><tr><td>2025</td><td class="n">1,055</td><td class="n">47,900</td><td class="n">184,000</td></tr><tr><td>2026</td><td class="n">1,240</td><td class="n">54,300</td><td class="n">190,000</td></tr></tbody></table>
<h3>규모별 이용률</h3><svg width="475" height="110">${bar('5~10명', 27, 6)}${bar('11~20명', 41, 40)}${bar('21~30명', 52, 74)}</svg>
<p>사무실이 클수록 이용률이 높았다. 21~30명 사무실의 이용률은 52%로, 5~10명 사무실의 두 배에 가까웠다.</p>
<h3>지역 차이</h3><p>수도권의 이용률은 44%, 그 밖의 지역은 29%였다. 배송이 늦고 기계 수리 기사가 적은 것이 차이를 만든 주된 원인으로 꼽혔다. 비수도권 응답자의 47%는 수리에 사흘 이상 걸린 적이 있다고 답했다.</p>
<p>온라인으로만 신청을 받는 업체는 비수도권에서 성장이 더뎠다. 방문 상담을 함께 하는 업체의 계약 전환율은 온라인 전용 업체보다 1.8배 높았다.</p>
<p>이 차이는 계약 기간에서도 나타났다. 수도권 사무실의 평균 계약 기간은 14개월이었지만 그 밖의 지역은 9개월에 그쳤고, 첫 석 달 안에 해지하는 비율도 두 배 가까이 높았다. 조사팀은 배송 거점을 늘리는 것보다 지역 수리 업체와 손잡고 이틀 안에 고쳐 주는 약속을 내거는 편이 해지를 줄이는 데 더 효과가 크다고 보았다.</p>
<h2 class="new">3. 해지 이유와 위험</h2>
<p>해지 이유 1위는 가격 인상(54%)이었고, 기계 고장(23%)과 맛에 대한 불만(14%)이 뒤를 이었다.</p>
<p>가격을 한 해에 한 번만 올린 업체의 해지율은 8%였지만, 두 번 넘게 올린 업체의 해지율은 31%에 달했다. 인상 폭보다 횟수가 더 큰 영향을 주었다.</p>
<h3>계약 전에 알리지 않은 비용</h3><p>응답자의 36%는 계약한 뒤에야 청소비나 최소 주문량을 알게 되었다고 답했다. 이 가운데 72%가 다시 계약하지 않겠다고 했다.</p>
<h2>4. 제안</h2>
<p>첫째, 가격 인상은 한 해에 한 번으로 줄이고 두 달 전에 알린다. 둘째, 청소비와 최소 주문량을 계약서 첫 쪽에 적는다. 셋째, 비수도권에는 이틀 안에 수리하는 지역 협력망을 먼저 만든다.</p>
<p>세 가지를 모두 지키면 해지율을 지금의 절반 수준으로 낮출 수 있을 것으로 기대한다.</p>`);

const application = page('커피 구독 신청서', `
<h1>커피 구독 신청서</h1><p class="sub">시험용 가상 자료 · 실제 사람이나 회사와 관계없음</p>
<h2>신청 정보</h2>
${['회사 이름', '담당자', '직원 수', '원두 종류', '청소 서비스'].map((label) => `<div class="row"><b>${label}</b></div>`).join('')}
<h2>요청 사항</h2><div style="height:90px"></div>
<h2 class="new">상담 기록</h2>
<p>상담 담당: 김가상 (전화 010-0000-1234, 이메일 gasang@example.com)</p>
<p>신청 회사의 대표 전화는 02-000-5678이며, 두 번째 담당자는 이가명 (전화 010-0000-9876)이다.</p>
<p>원두는 매달 첫째 주에 배송하고, 기계 청소는 두 달에 한 번 진행하기로 했다.</p>
<h2 class="new">안내</h2><p>이 쪽은 쪽 편집을 시험하려고 넣었다. 지우거나 옮겨도 된다.</p>`);

const browser = await chromium.launch();
const print = async (html) => {
  const tab = await browser.newPage();
  await tab.setContent(html);
  await tab.evaluate(() => document.fonts.ready);
  return tab.pdf({ preferCSSPageSize: true, printBackground: true, outline: true, tagged: true });
};
await writeFile(`${here}/report.pdf`, await print(report));
const form = await print(application);
await browser.close();

const engine = createLocalEngine({ runtime: { prefer: 'wasm' } });
const doc = await engine.open({ kind: 'bytes', bytes: form });
const [first] = (await doc.pages.list()).pages;
/** 글자 오른쪽에 칸을 놓는다 */
const beside = async (text, width = 200, height = 21, dy = -2) => {
  const { matches } = await doc.search.query({ text, limit: { pages: 1 } });
  const { y } = matches.at(-1).segments[0].rect;
  return [{ page: first.ref, rect: { x: 145, y: y + dy, width, height }, fontSize: 10, color: '#8a96a5', strokeWidth: 1 }];
};
await doc.forms.create({ kind: 'text', name: 'company', required: true, alternateName: '회사 이름', widgets: await beside('회사 이름') });
await doc.forms.create({ kind: 'text', name: 'manager', required: true, alternateName: '담당자', widgets: await beside('담당자') });
await doc.forms.create({ kind: 'text', name: 'headcount', maxLength: 4, alternateName: '직원 수', widgets: await beside('직원 수', 60) });
await doc.forms.create({ kind: 'combobox', name: 'bean', alternateName: '원두 종류', options: ['고소한 맛', '산미 있는 맛', '디카페인'].map((label) => ({ label, value: label })), widgets: await beside('원두 종류', 120) });
await doc.forms.create({ kind: 'checkbox', name: 'cleaning', alternateName: '청소 서비스', widgets: await beside('청소 서비스', 16, 16, 0) });
const [note] = await beside('요청 사항');
await doc.forms.create({ kind: 'text', name: 'note', multiline: true, alternateName: '요청 사항', widgets: [{ ...note, rect: { x: 46, y: note.rect.y + 34, width: 330, height: 60 } }] });
const bytes = await doc.download({ mode: 'rewrite' });
await writeFile(`${here}/application.pdf`, bytes);
await engine.destroy();
// locked.pdf는 여기서 만들지 않는다. 다시 만들려면(비밀번호 1234):
// python -c "import pikepdf as p; p.open('report.pdf').save('locked.pdf', encryption=p.Encryption(user='1234', owner='1234'))"
