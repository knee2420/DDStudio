import {
  BookOpenText, Bot, Check, ChevronRight, CircleDashed, CircleHelp, CircleSlash, Clock, Command, Eye, FilePlus, FileText, FolderOpen, FolderPlus, FolderTree, GitCommitHorizontal, History, LayoutPanelLeft, Library, ListChecks, ListTree, Ellipsis, Menu, MessageSquare, MessageSquarePlus, PanelLeft, PanelRight, Pencil, Quote, Save, Search, Settings, SunMoon, Trash2, X,
  type LucideIcon,
} from 'lucide-react';

/** 등록할 때는 이름만 적는다. 그림을 아는 곳은 여기뿐이다 */
const ICONS: Readonly<Record<string, LucideIcon>> = {
  'chat-new': MessageSquarePlus, check: Check, 'chevron-right': ChevronRight, clock: Clock, close: X, eye: Eye, pending: CircleDashed, blocked: CircleSlash,
  'book-open': BookOpenText, bot: Bot, command: Command, 'file-plus': FilePlus, file: FileText, 'folder-open': FolderOpen, 'folder-plus': FolderPlus, folder: FolderTree, commit: GitCommitHorizontal, history: History, layout: LayoutPanelLeft, library: Library,
  review: ListChecks, outline: ListTree, menu: Menu, more: Ellipsis, chat: MessageSquare, 'panel-left': PanelLeft, 'panel-right': PanelRight, pencil: Pencil, quote: Quote, save: Save, search: Search, settings: Settings, 'sun-moon': SunMoon, trash: Trash2,
};

export function Icon({ name, size = 16 }: { name: string | undefined; size?: number }) {
  const Picture = (name && ICONS[name]) || CircleHelp;
  return <Picture size={size} aria-hidden />;
}
