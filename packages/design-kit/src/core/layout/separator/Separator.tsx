import { Separator as BaseSeparator } from '@base-ui/react/separator';
import { mergeClassName } from '../../../shared/cn';
import './separator.css';

export type SeparatorProps = BaseSeparator.Props;

export function Separator({ className, ...props }: SeparatorProps) {
  return <BaseSeparator className={mergeClassName('dd-separator', className)} {...props} />;
}
