import { Button, type ButtonProps } from 'design-kit/core/inputs/button';
import type { LucideIcon } from 'lucide-react';

/** 아이콘만 있는 단추. 이름은 화면 읽기 프로그램과 마우스를 올렸을 때 보인다 */
export function IconButton({ label, icon: Icon, ...props }: { label: string; icon: LucideIcon } & Omit<ButtonProps, 'children'>) {
  return (
    <Button size="icon" variant="ghost" aria-label={label} title={label} {...props}>
      <Icon size={15} aria-hidden />
    </Button>
  );
}
