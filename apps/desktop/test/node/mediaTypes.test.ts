import { BLOCKNOTE_MEDIA_EXTENSIONS } from 'editor-blocknote/light';
import { expect, it } from 'vitest';
import { MEDIA_TYPES } from '../../src/platform/files/common/mediaTypes';

it('블록으로 넣을 수 있는 파일은 모두 화면에 줄 수 있다', () => {
  for (const [kind, extensions] of Object.entries(BLOCKNOTE_MEDIA_EXTENSIONS)) {
    for (const extension of extensions) expect(MEDIA_TYPES[extension], extension).toMatch(kind === 'pdf' ? /^application\/pdf$/ : new RegExp(`^${kind}/`));
  }
});
