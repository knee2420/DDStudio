import { Menubar as BaseMenubar } from '@base-ui/react/menubar';
import { mergeClassName } from '../../../shared/cn';
import './menubar.css';

export type MenubarProps = BaseMenubar.Props;

export function Menubar({ className, ...props }: MenubarProps) {
  return <BaseMenubar className={mergeClassName('dd-menubar', className)} {...props} />;
}
