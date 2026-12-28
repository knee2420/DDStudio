import './workspaces.css';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { registerOverlay } from '../../../browser/overlays';
import { ManageWorkspaces } from '../../../services/workspace/common/workspace';
import { managing, WorkspaceManager } from './workspaceManager';

registerOverlay({ id: 'workspaceManager', component: WorkspaceManager });
registerAction(ManageWorkspaces, { title: '작업 폴더 관리', icon: 'settings', menus: [{ id: MenuId.Workspace, group: '1_open', order: 2 }, { id: MenuId.AppFile, group: '1_open', order: 1.5 }] }, () => managing.set(true));
