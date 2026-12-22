import type { Dictionary } from '@blocknote/core';
import * as locales from '@blocknote/core/locales';
import type { EditorServices } from '../common/services';
import { message } from './messages';

/** BlockNote의 문구에, 우리가 더한 파일 블록의 글자만 더한다 */
export function editorDictionary(services: EditorServices): Dictionary {
  const base = locales[services.language ?? 'ko'];
  const { file_blocks: blocks, file_panel: panel } = base;
  const buttons = { pdf: message(services, 'block.pdf'), youtube: message(services, 'block.youtube'), bookmark: message(services, 'block.bookmark'), embed: message(services, 'block.embed') };
  return {
    ...base,
    file_blocks: { ...blocks, add_button_text: { ...blocks.add_button_text, ...buttons } },
    file_panel: {
      upload: { ...panel.upload, file_placeholder: { ...panel.upload.file_placeholder, pdf: message(services, 'file.uploadPdf') } },
      embed: { ...panel.embed, embed_button: { ...panel.embed.embed_button, pdf: message(services, 'file.embedPdf') } },
    },
  };
}
