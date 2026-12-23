import { useEffect, useState } from 'react';
import type { RenderSource } from '../src/index';
import { addPdfFonts } from '../src/react';
import { makeSamplePdf } from './samplePdf';
import applicationUrl from './samples/application.pdf?url';
import lockedUrl from './samples/locked.pdf?url';
import reportUrl from './samples/report.pdf?url';

const FILES = {
  report: { name: '시장조사.pdf', url: reportUrl },
  application: { name: '신청서.pdf', url: applicationUrl },
  locked: { name: '잠긴 문서.pdf', url: lockedUrl },
};
export type SampleName = keyof typeof FILES | 'long';

let fonts: Promise<void> | undefined;
/** 메모와 양식의 한글을 그릴 글꼴. 창마다 한 번만 넣는다 */
const loadFonts = () =>
  (fonts ??= fetch('/korean-font').then(async (response) => {
    // 글꼴 주소가 없는 서버는 대신 HTML을 줄 수 있다
    if (response.headers.get('Content-Type') === 'font/ttf') await addPdfFonts([{ key: 'korean', familyName: 'Korean', data: new Uint8Array(await response.arrayBuffer()) }]);
    else console.warn('이 컴퓨터에서 한글 글꼴을 찾지 못해 메모와 양식의 한글이 네모로 보입니다');
  }));

export async function loadSample(sample: SampleName): Promise<RenderSource> {
  await loadFonts();
  if (sample === 'long') return { id: 'long', name: '120쪽.pdf', bytes: makeSamplePdf(120) };
  const { name, url } = FILES[sample];
  return { id: sample, name, bytes: new Uint8Array(await (await fetch(url)).arrayBuffer()) };
}

export function useSample(sample: SampleName): RenderSource | null {
  const [source, setSource] = useState<RenderSource | null>(null);
  useEffect(() => {
    let live = true;
    setSource(null);
    void loadSample(sample).then((next) => live && setSource(next));
    return () => void (live = false);
  }, [sample]);
  return source;
}
