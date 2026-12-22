import { Toolbar as BaseToolbar } from '@base-ui/react/toolbar';
import { mergeClassName } from '../../../shared/cn';
import './toolbar.css';

function Root({ className, ...props }: BaseToolbar.Root.Props) {
  return <BaseToolbar.Root className={mergeClassName('dd-toolbar', className)} {...props} />;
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
  Link,
  Input: BaseToolbar.Input,
  Separator,
});
