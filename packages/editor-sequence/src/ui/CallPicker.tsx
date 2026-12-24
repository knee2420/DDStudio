import { Menu } from 'design-kit/core/overlays/menu';
import type { LibraryFile } from '../core/types';

interface CallPickerProps {
  /** 누른 단추. null이면 닫혀 있다 */
  anchor: Element | null;
  files: readonly LibraryFile[];
  onPick: (file: LibraryFile) => void;
  onClose: () => void;
}

/** 불러 쓸 원문 고르기 */
export function CallPicker({ anchor, files, onPick, onClose }: CallPickerProps) {
  return (
    <Menu.Root open={anchor !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Menu.Portal>
        <Menu.Positioner anchor={anchor} align="start">
          <Menu.Popup aria-label="부를 원문">
            {files.length === 0 && <Menu.Item disabled>「부르는 법」을 적은 그림이 아직 없습니다</Menu.Item>}
            {files.map((file) => (
              <Menu.Item key={`${file.folder}/${file.name}`} onClick={() => onPick(file)}>
                {file.name}
                {file.folder && <Menu.Shortcut>{file.folder}</Menu.Shortcut>}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
