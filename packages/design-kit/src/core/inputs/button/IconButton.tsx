import type { ReactNode } from 'react';
import { Button, type ButtonProps } from './Button';

export type IconButtonProps = Omit<ButtonProps, 'size' | 'aria-label' | 'children'> & {
  /** 그림만으로는 무엇인지 모른다. 읽어 주는 이름이자 기본 말풍선이 된다 */
  label: string;
  size?: 'sm' | 'xs';
  children?: ReactNode;
};

/** 그림만 있는 단추. 이름을 빠뜨릴 수 없다 */
export function IconButton({ label, size = 'sm', variant = 'ghost', title = label, ...props }: IconButtonProps) {
  return <Button size={size === 'xs' ? 'icon-xs' : 'icon'} variant={variant} aria-label={label} title={title} {...props} />;
}
