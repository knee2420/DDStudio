import { Markdown } from '@tiptap/markdown';
import { DocumentMarkdownManager } from './DocumentMarkdownManager';
import { splitFrontmatter } from './frontmatterSource';

/**
 * Tiptap의 Markdown 확장에 우리 변환기를 끼운 것.
 * `editor.getMarkdown()`, `editor.markdown`, `setContent`·`insertContent`·`insertContentAt`의 `contentType: 'markdown'`이 모두 이 변환기를 쓴다
 */
export const DocumentMarkdown = Markdown.extend({
  onBeforeCreate() {
    const { editor } = this;
    const manager = new DocumentMarkdownManager(editor.extensionManager.baseExtensions);
    this.storage.manager = manager;
    editor.markdown = manager;
    editor.getMarkdown = () => manager.serialize(editor.getJSON());
    const { content, contentType } = editor.options;
    if (contentType === 'markdown' && typeof content === 'string') editor.options.content = manager.parse(content);
  },
  addCommands() {
    const official = this.parent!();
    return {
      ...official,
      // Tiptap은 본문만 바꾼다. 속성(frontmatter)도 함께 바꾼다
      setContent: (content, options) => (props) => {
        const done = official.setContent!(content, options)(props);
        if (done && props.dispatch && options?.contentType === 'markdown' && typeof content === 'string') {
          props.tr.setDocAttribute('frontmatter', splitFrontmatter(content.replace(/\r\n?/g, '\n')).frontmatter);
        }
        return done;
      },
    };
  },
});
