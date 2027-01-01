import { IconButton as KitIconButton, type IconButtonProps } from 'design-kit/core/inputs/button';
import type { LucideIcon } from 'lucide-react';

/** 이 패키지의 그림 단추. 그림의 크기를 한곳에서 정한다 */
export function IconButton({ icon: Icon, ...props }: { icon: LucideIcon } & Omit<IconButtonProps, 'children'>) {
  return (
    <KitIconButton {...props}>
      <Icon size={15} aria-hidden />
    </KitIconButton>
  );
}
