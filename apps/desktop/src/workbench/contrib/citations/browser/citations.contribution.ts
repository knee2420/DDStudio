import './citations.css';
import { citationStyles } from 'citation-manager';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { registerOverlay } from '../../../browser/overlays';
import { registerSettingRow } from '../../../common/settingPages';
import { IEditorService } from '../../../services/editor/common/editorService';
import { registerExportExtra } from '../../export/common/export';
import { readCitationLinks, writeReferences } from '../common/citationLinks';
import { CitationStyleSetting, FindCitation, ICitationsService, WriteReferenceList } from '../common/citations';
import { CitationCardLayer } from './citationCard';
import { CitationSearch, citationSearch } from './citationSearch';
import './citationsService';

registerOverlay({ id: 'citationSearch', component: CitationSearch });
registerDocumentLayer({ id: 'citationCard', place: 'over', order: 6, component: CitationCardLayer });
registerSettingRow(CitationStyleSetting, { page: 'documents', order: 9, detail: '바꾸면 열어 둔 문서의 인용과 참고문헌이 바로 새 양식이 됩니다', choices: citationStyles.map(({ id, title }) => ({ value: id as 'apa', label: title })) });

registerExportExtra({
  id: 'references',
  label: '참고문헌',
  initial: true,
  apply: (accessor, _, markdown) => (readCitationLinks(markdown).length === 0 ? markdown : writeReferences(markdown, new Map(accessor.get(ICitationsService).all.get().map((citation) => [citation.citationId, citation])), accessor.get(ISettingsService).observe(CitationStyleSetting).get())),
});

registerAction(FindCitation, { title: '인용 찾기', feature: 'citations', icon: 'quote', when: 'documentOpen', keybinding: 'Ctrl+Shift+C', menus: [{ id: MenuId.DocumentSelection, order: 3 }, { id: MenuId.DocumentMore, group: '3_citations', order: 1 }, { id: MenuId.AppEdit, group: '5_citations', order: 1 }] }, (accessor) => {
  const selected = accessor.get(IEditorService).activeView.get()?.selection()?.text ?? '';
  citationSearch.set(selected.replace(/\s+/g, ' ').slice(0, 200));
});
registerAction(WriteReferenceList, { title: '참고문헌 넣기', feature: 'citations', icon: 'library', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '3_citations', order: 2 }, { id: MenuId.AppEdit, group: '5_citations', order: 2 }] }, async (accessor) => {
  const uri = accessor.get(IEditorService).active.get()?.uri;
  if (!uri || !/\.md$/i.test(uri)) throw new AppError('invalid', 'Markdown 문서를 열고 하세요');
  await accessor.get(ICitationsService).writeReferences(uri);
});
