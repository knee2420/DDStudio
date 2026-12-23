import { Bot, Eye, FileText, FolderTree, ListTree, Settings, Terminal } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PanelIconKey } from '../common/panelRegistry';

export function renderPanelIcon(key?: PanelIconKey, size = 14): ReactNode {
  switch (key) {
    case 'folder':
      return <FolderTree size={size} />;
    case 'outline':
      return <ListTree size={size} />;
    case 'agent':
      return <Bot size={size} />;
    case 'terminal':
      return <Terminal size={size} />;
    case 'settings':
      return <Settings size={size} />;
    case 'inspect':
      return <Eye size={size} />;
    case 'file':
    default:
      return <FileText size={size} />;
  }
}
