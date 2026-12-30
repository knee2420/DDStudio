import type { JSONContent } from '@tiptap/core';
import { basicBlocks } from '../basicBlocks';
import type { Contribution } from '../DocumentEditor';
import { BlockConverter } from './BlockConverter';
import { DocumentMarkdown } from './DocumentMarkdown';
import { DocumentMarkdownManager } from './DocumentMarkdownManager';
import { storageExtensions } from './storageExtensions';

const NONE: Contribution[] = [];
const converters = new WeakMap<readonly Contribution[], DocumentMarkdown>();

/** 기능 목록이 같으면 변환기를 다시 만들지 않는다 */
export function documentMarkdown(contributions: readonly Contribution[] = NONE): DocumentMarkdown {
  let converter = converters.get(contributions);
  if (!converter) converters.set(contributions, (converter = build(contributions)));
  return converter;
}

function build(contributions: readonly Contribution[]): DocumentMarkdown {
  const manager = new DocumentMarkdownManager(storageExtensions(contributions.flatMap(({ storage = [] }) => storage)));
  const all = [basicBlocks, ...contributions];
  const blocks = Object.assign({}, ...all.map(({ blocks }) => blocks));
  // 기능이 정한 규칙을 바탕보다 먼저 본다
  const rules = all.toReversed().flatMap(({ storageRules }) => storageRules ?? []);
  return new DocumentMarkdown(manager, new BlockConverter(blocks, rules, (node) => manager.serialize({ type: 'doc', content: [node] }).trimEnd()));
}

// 편집기 없이 하는 변환. 편집기가 있으면 editor.getMarkdown()을 쓴다

export const parseMarkdown = (markdown: string, extensions?: readonly Contribution[]): JSONContent => documentMarkdown(extensions).parse(markdown);
export const serializeMarkdown = (doc: JSONContent, extensions?: readonly Contribution[]): string => documentMarkdown(extensions).serialize(doc);
export const splitBlocks = (markdown: string, extensions?: readonly Contribution[]) => documentMarkdown(extensions).split(markdown);

/** 블록 끝에 적은 이름 `^이름` */
export const BLOCK_NAME = /(?:^|\s+)\^([\w-]+)$/;
