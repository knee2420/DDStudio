import { Toolbar as BaseToolbar } from '@base-ui/react/toolbar';
import { mergeClassName } from '../../../shared/cn';
import './toolbar.css';

export type ToolbarProps = BaseToolbar.Root.Props & {
  /** floating은 떠 있는 막대, bar는 칸을 가로지르는 막대 */
  variant?: 'floating' | 'bar';
};

function Root({ variant = 'floating', className, ...props }: ToolbarProps) {
  return <BaseToolbar.Root data-variant={variant} className={mergeClassName('dd-toolbar', className)} {...props} />;
}

function Group({ className, ...props }: BaseToolbar.Group.Props) {
  return <BaseToolbar.Group className={mergeClassName('dd-toolbar-group', className)} {...props} />;
}

function Button({ className, ...props }: BaseToolbar.Button.Props) {
  return <BaseToolbar.Button className={mergeClassName('dd-toolbar-btn', className)} {...props} />;
}

function Link({ className, ...props }: BaseToolbar.Link.Props) {
  return <BaseToolbar.Link className={mergeClassName('dd-toolbar-link', className)} {...props} />;
}

function Separator({ className, ...props }: BaseToolbar.Separator.Props) {
  return <BaseToolbar.Separator className={mergeClassName('dd-toolbar-separator', className)} {...props} />;
}

export const Toolbar = Object.assign(Root, {
  Root,
  Group,
  Button,
  /** 모양 없이 화살표로 옮겨 다니는 자리만 준다. `render`로 Button 등을 넣는다 */
  Item: BaseToolbar.Button,
  Link,
  Input: BaseToolbar.Input,
  Separator,
});
