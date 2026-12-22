import { hotkeysCoreFeature, selectionFeature, syncDataLoaderFeature } from '@headless-tree/core';
import { useTree } from '@headless-tree/react';
import { ChevronRight, FileText, Folder, FolderOpen } from 'lucide-react';
import { useRef, useState } from 'react';
import { cn } from '../../../shared/cn';
import './tree.css';

export interface TreeNodeData {
  id: string;
  label: string;
  children?: string[];
}

export interface TreeProps {
  rootId: string;
  nodes: Record<string, TreeNodeData>;
  initialExpandedItems?: string[];
  initialSelectedItems?: string[];
  onSelect?: (selectedIds: string[]) => void;
  ariaLabel?: string;
  className?: string;
}

export function Tree({
  rootId,
  nodes,
  initialExpandedItems = [],
  initialSelectedItems = [],
  onSelect,
  ariaLabel = '탐색 트리',
  className,
}: TreeProps) {
  const [expandedItems, setExpandedItems] = useState<string[]>(initialExpandedItems);
  const [selectedItems, setSelectedItems] = useState<string[]>(initialSelectedItems);
  const selectedRef = useRef(selectedItems);
  selectedRef.current = selectedItems;

  const tree = useTree<TreeNodeData>({
    rootItemId: rootId,
    state: {
      expandedItems,
      selectedItems,
    },
    setExpandedItems,
    setSelectedItems: (updater) => {
      const next = typeof updater === 'function' ? updater(selectedRef.current) : updater;
      selectedRef.current = next;
      setSelectedItems(next);
      onSelect?.(next);
    },
    getItemName: (item) => item.getItemData()?.label ?? item.getId(),
    isItemFolder: (item) => Boolean(item.getItemData()?.children?.length),
    dataLoader: {
      getItem: (itemId) => nodes[itemId] ?? { id: itemId, label: itemId },
      getChildren: (itemId) => nodes[itemId]?.children ?? [],
    },
    features: [syncDataLoaderFeature, selectionFeature, hotkeysCoreFeature],
  });

  return (
    <div {...tree.getContainerProps(ariaLabel)} className={cn('dd-tree', className)}>
      {tree.getItems().map((item) => {
        const level = item.getItemMeta().level;
        const isFolder = item.isFolder();
        const isExpanded = item.isExpanded();
        return (
          <div
            {...item.getProps()}
            key={item.getId()}
            className="dd-tree-item"
            style={{ paddingLeft: `${8 + level * 14}px` }}
          >
            <span className="dd-tree-chevron" data-expanded={isExpanded || undefined}>
              {isFolder ? <ChevronRight size={13} /> : null}
            </span>
            <span className="dd-tree-icon">
              {isFolder ? isExpanded ? <FolderOpen size={14} /> : <Folder size={14} /> : <FileText size={14} />}
            </span>
            <span className="dd-tree-label">{item.getItemName()}</span>
          </div>
        );
      })}
    </div>
  );
}
