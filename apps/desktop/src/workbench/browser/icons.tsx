import {
  BookOpenText, Bot, Check, ChevronRight, ChevronsUpDown, CircleDashed, CircleHelp, CircleSlash, Clock, Command, Eye, FilePlus, FileText, Folder, FolderOpen, FolderPlus, FolderTree, GitCommitHorizontal, Globe, History, LayoutPanelLeft, Library, Link, ListChecks, ListTree, Ellipsis, Menu, MessageSquare, MessageSquarePlus, PanelLeft, PanelRight, PanelsTopLeft, Pencil, Pin, Quote, Save, Search, Settings, SunMoon, Trash2, X,
  type LucideIcon,
} from 'lucide-react';

/** 등록할 때는 이름만 적는다. 그림을 아는 곳은 여기뿐이다 */
const ICONS: Readonly<Record<string, LucideIcon>> = {
  'chat-new': MessageSquarePlus, check: Check, 'chevron-right': ChevronRight, 'chevrons-up-down': ChevronsUpDown, help: CircleHelp, clock: Clock, close: X, eye: Eye, pending: CircleDashed, blocked: CircleSlash,
  'book-open': BookOpenText, bot: Bot, command: Command, 'file-plus': FilePlus, file: FileText, 'folder-closed': Folder, 'folder-open': FolderOpen, 'folder-plus': FolderPlus, folder: FolderTree, commit: GitCommitHorizontal, history: History, layout: LayoutPanelLeft, library: Library, link: Link,
  review: ListChecks, outline: ListTree, menu: Menu, more: Ellipsis, chat: MessageSquare, 'panel-left': PanelLeft, 'panel-right': PanelRight, pencil: Pencil, pin: Pin, tabs: PanelsTopLeft, globe: Globe, quote: Quote, save: Save, search: Search, settings: Settings, 'sun-moon': SunMoon, trash: Trash2,
};

export function Icon({ name, size = 16 }: { name: string | undefined; size?: number }) {
  const Picture = (name && ICONS[name]) || CircleHelp;
  return <Picture size={size} aria-hidden />;
}
