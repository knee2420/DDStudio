import {
  ChevronDown, ChevronsLeft, CircleCheck, Film, FolderSearch, Image, Maximize2, RotateCcw, Upload, CornerUpLeft, LayoutGrid, ArrowDown, ArrowLeft, Crop, BookOpenText, Bot, Sparkles, ThumbsDown, ThumbsUp, Undo2, Square, ArrowRight, ArrowUp, MessageSquareQuote, NotebookPen, Plus, Copy, Highlighter, Network, ExternalLink, RefreshCw, StickyNote, Check, ChevronRight, ChevronsUpDown, CircleDashed, CircleHelp, CircleSlash, Clock, Command, Eye, FilePlus, FileText, Folder, FolderOpen, FolderPlus, FolderTree, GitCommitHorizontal, Globe, History, LayoutPanelLeft, Library, Link, Lock, CircleUser,  ListChecks, ListTree, Ellipsis, Menu, MessageSquare, MessageSquarePlus, PanelLeft, PanelRight, PanelsTopLeft, Pencil, Pin, Quote, Save, Search, Settings, SunMoon, Trash2, X,
  type LucideIcon,
} from 'lucide-react';

/** 등록할 때는 이름만 적는다. 그림을 아는 곳은 여기뿐이다 */
const ICONS: Readonly<Record<string, LucideIcon>> = {
  'chevron-down': ChevronDown, 'chevrons-left': ChevronsLeft, 'check-circle': CircleCheck, film: Film, 'folder-search': FolderSearch, image: Image, maximize: Maximize2, reopen: RotateCcw, upload: Upload,
  'send-to': CornerUpLeft, grid: LayoutGrid, sparkles: Sparkles, 'thumbs-up': ThumbsUp, 'thumbs-down': ThumbsDown, undo: Undo2, stop: Square, 'arrow-right': ArrowRight, 'arrow-left': ArrowLeft, 'arrow-up': ArrowUp, 'arrow-down': ArrowDown, crop: Crop, comment: MessageSquareQuote, note: NotebookPen, memo: StickyNote, plus: Plus, copy: Copy, highlight: Highlighter, graph: Network, external: ExternalLink, refresh: RefreshCw,
  'chat-new': MessageSquarePlus, check: Check, 'chevron-right': ChevronRight, 'chevrons-up-down': ChevronsUpDown, help: CircleHelp, clock: Clock, close: X, eye: Eye, pending: CircleDashed, blocked: CircleSlash,
  'book-open': BookOpenText, bot: Bot, command: Command, 'file-plus': FilePlus, file: FileText, 'folder-closed': Folder, 'folder-open': FolderOpen, 'folder-plus': FolderPlus, folder: FolderTree, commit: GitCommitHorizontal, history: History, layout: LayoutPanelLeft, library: Library, lock: Lock, account: CircleUser, link: Link,
  review: ListChecks, outline: ListTree, menu: Menu, more: Ellipsis, chat: MessageSquare, 'panel-left': PanelLeft, 'panel-right': PanelRight, pencil: Pencil, pin: Pin, tabs: PanelsTopLeft, globe: Globe, quote: Quote, save: Save, search: Search, settings: Settings, 'sun-moon': SunMoon, trash: Trash2,
};

export function Icon({ name, size = 16 }: { name: string | undefined; size?: number }) {
  const Picture = (name && ICONS[name]) || CircleHelp;
  return <Picture size={size} aria-hidden />;
}
