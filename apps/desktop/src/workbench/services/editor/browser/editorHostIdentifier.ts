import type { EditorHost } from '../../../../editor/browser/editorPane';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 편집기가 부탁하는 일을 앱의 서비스에 잇는다. 하는 것은 editorHost.ts */
export const IEditorHost = createServiceIdentifier<EditorHost>('editorHost');
