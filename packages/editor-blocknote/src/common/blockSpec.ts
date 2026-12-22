import { createBlockSpec, type BlockConfig, type BlockSpec } from '@blocknote/core';

/**
 * 화면 없는 블록. BlockNote는 블록마다 그리는 법을 함께 받는데, 화면 없는 편집기는 그 함수를 부르지 않는다.
 * common 층은 블록의 모양(config)과 규칙(rules)만 정하고, browser 층이 같은 것에 화면을 더해 같은 이름으로 넣는다.
 */
export function blockWithoutView(config: BlockConfig, rules: object = {}): BlockSpec {
  const box = () => document.createElement('div');
  const view = {
    render: () => (config.content === 'none' ? { dom: box() } : ((dom) => ({ dom, contentDOM: dom }))(box())),
    renderFrame: () => ((dom) => ({ dom, slot: dom }))(box()),
  };
  const create = createBlockSpec as unknown as (config: object, rules: object) => () => BlockSpec;
  return create(config, { ...rules, ...(config.layoutOnly ? { renderFrame: view.renderFrame } : { render: view.render }) })();
}

/** 파일을 올리지 않고 웹 주소로만 채우는 블록(북마크, YouTube)의 규칙. 받는 파일이 없는 파일 블록이다 */
export const addressRules = { meta: { fileBlockAccept: [] } };

/** 안의 블록을 자기 것으로 갖는 블록(콜아웃, 각주)의 키보드. 빈 줄에서 Enter를 누르면 밖으로 나간다 */
export const bodyKeyboard = { enter: 'into-children', childrenCanOutdent: false, emptyChildEnter: 'exit-at-end' } as const;
