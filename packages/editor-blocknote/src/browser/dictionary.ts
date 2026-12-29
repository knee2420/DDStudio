import type { Dictionary } from '@blocknote/core';
import * as locales from '@blocknote/core/locales';
import type { EditorServices } from '../common/services';
import { message } from './messages';

/** BlockNote의 문구에, 우리가 더한 파일 블록의 글자만 더한다 */
export function editorDictionary(services: EditorServices): Dictionary {
  const base = locales[services.language ?? 'ko'];
  const { file_blocks: blocks, file_panel: panel, formatting_toolbar: toolbar } = base;
  const buttons = { pdf: message(services, 'block.pdf'), youtube: message(services, 'block.youtube'), bookmark: message(services, 'block.bookmark'), embed: message(services, 'block.embed') };
  const editCaption = message(services, 'file.editCaption');
  const renamePdf = message(services, 'file.renamePdf');
  return {
    ...base,
    formatting_toolbar: {
      ...toolbar,
      file_caption: { tooltip: editCaption, input_placeholder: editCaption },
      file_replace: { tooltip: { ...toolbar.file_replace.tooltip, pdf: message(services, 'file.replacePdf') } },
      file_rename: {
        tooltip: { ...toolbar.file_rename.tooltip, pdf: renamePdf },
        input_placeholder: { ...toolbar.file_rename.input_placeholder, pdf: renamePdf },
      },
      file_download: { tooltip: { ...toolbar.file_download.tooltip, pdf: message(services, 'file.downloadPdf') } },
      file_delete: { tooltip: { ...toolbar.file_delete.tooltip, pdf: message(services, 'file.deletePdf') } },
    },
    file_blocks: { ...blocks, add_button_text: { ...blocks.add_button_text, ...buttons } },
    file_panel: {
      upload: { ...panel.upload, file_placeholder: { ...panel.upload.file_placeholder, pdf: message(services, 'file.uploadPdf') } },
      embed: { ...panel.embed, embed_button: { ...panel.embed.embed_button, pdf: message(services, 'file.embedPdf') } },
    },
  };
}
