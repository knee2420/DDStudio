// 화면에서 도는 기능을 모두 불러온다. 불러오면 스스로 등록한다
import '../platform/commands/common/commands';
import '../platform/contextkey/common/contextkey';
import '../platform/dialogs/common/dialogs';
import '../platform/keybinding/browser/keybindingService';
import '../platform/lifecycle/browser/lifecycleService';
import '../platform/notification/common/notification';
import '../platform/settings/browser/settingsService';

import './browser/layout';
import './browser/actions/layoutActions';
import './browser/parts/editor/documentTab';
import './services/decorations/browser/decorationsService';
import './services/tabDecorations/browser/tabDecorationsService';
import './services/editor/browser/editorHost';
import './services/editor/browser/editorService';
import './services/editor/browser/sourceViewModels';
import './services/files/browser/documentIndex';
import './services/files/browser/fileService';
import './services/searchIndex/browser/searchIndexService';
import './services/textfile/browser/textFileService';
import './services/workspace/browser/workspaceService';

import './contrib/files/browser/files.contribution';
import './contrib/opener/browser/opener.contribution';
import './contrib/quickaccess/browser/quickAccess.contribution';
import './contrib/search/browser/search.contribution';
import './contrib/backlinks/browser/backlinks.contribution';
import './contrib/versions/browser/versions.contribution';
import './contrib/review/browser/review.contribution';
import './contrib/documentTools/browser/documentTools.contribution';
import './contrib/screenMarks/browser/screenMarks.contribution';
import './contrib/sources/browser/sources.contribution';
import './contrib/marks/browser/marks.contribution';
import './contrib/evidence/browser/evidence.contribution';
import './contrib/workspaces/browser/workspaces.contribution';
import './contrib/preferences/browser/preferences.contribution';
import './contrib/help/browser/help.contribution';
