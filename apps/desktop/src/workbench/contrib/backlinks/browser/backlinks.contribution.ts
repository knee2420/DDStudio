import './backlinks.css';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { ILayoutService } from '../../../browser/layout';
import { registerSettingRow } from '../../../common/settingPages';
import { registerView } from '../../../common/views';
import { IFileService } from '../../../services/files/common/fileService';
import { ISearchIndexService } from '../../../services/searchIndex/common/searchIndex';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { BacklinksView, LinksToHere } from './backlinksView';
import { KeepLinksSetting, LinkKeeper } from './linkKeeper';

const BACKLINKS_VIEW = 'backlinks';
export const ShowBacklinks = defineCommand('backlinks.show');

registerDocumentLayer({ id: 'linksToHere', place: 'end', order: 2, component: LinksToHere });
registerView({ id: BACKLINKS_VIEW, title: '연결', icon: 'link', location: 'right', order: 5, component: BacklinksView });
registerAction(ShowBacklinks, { title: '이 문서와 이어진 문서 보기', icon: 'link', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '3_file', order: 2 }] }, (accessor) => accessor.get(ILayoutService).showView(BACKLINKS_VIEW));
registerSettingRow(KeepLinksSetting, { page: 'documents', order: 1, detail: '문서의 이름을 바꾸거나 옮기면, 그 문서를 이은 다른 문서의 링크도 새 이름으로 고칩니다' });
windowContributions.register('linkKeeper', LinkKeeper, [IFileService, ITextFileService, ISearchIndexService, ISettingsService, INotificationService]);
