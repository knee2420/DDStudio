import { child, elements, find, type XmlElement } from './xml';

/** 오피스 문서의 그림이 가리키는 것. link는 관계 파일(`_rels`)의 번호 */
export function picturesIn(element: XmlElement): { link: string; alt: string }[] {
  const alt = find(element, 'docPr')?.attributes['descr'] ?? find(element, 'cNvPr')?.attributes['descr'] ?? '';
  const links = (parent: XmlElement): string[] =>
    elements(parent).flatMap((each) => {
      // 같은 그림을 새 방식과 옛 방식으로 두 번 적은 것이다
      if (each.name === 'AlternateContent') return links({ ...each, children: [child(each, 'Choice') ?? child(each, 'Fallback') ?? ''] });
      const link = each.name === 'blip' ? each.attributes['embed'] : each.name === 'imagedata' ? each.attributes['id'] : undefined;
      return link === undefined ? links(each) : [link];
    });
  return links(element).map((link) => ({ link, alt }));
}
