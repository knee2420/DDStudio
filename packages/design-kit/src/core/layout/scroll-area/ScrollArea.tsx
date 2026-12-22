import { ScrollArea as BaseScrollArea } from '@base-ui/react/scroll-area';
import { mergeClassName } from '../../../shared/cn';
import './scroll-area.css';

function Root({ className, ...props }: BaseScrollArea.Root.Props) {
  return <BaseScrollArea.Root className={mergeClassName('dd-scroll-area', className)} {...props} />;
}

function Viewport({ className, ...props }: BaseScrollArea.Viewport.Props) {
  return <BaseScrollArea.Viewport className={mergeClassName('dd-scroll-area-viewport', className)} {...props} />;
}

function Scrollbar({ className, ...props }: BaseScrollArea.Scrollbar.Props) {
  return <BaseScrollArea.Scrollbar className={mergeClassName('dd-scroll-area-scrollbar', className)} {...props} />;
}

function Thumb({ className, ...props }: BaseScrollArea.Thumb.Props) {
  return <BaseScrollArea.Thumb className={mergeClassName('dd-scroll-area-thumb', className)} {...props} />;
}

export const ScrollArea = Object.assign(Root, {
  Root,
  Viewport,
  Content: BaseScrollArea.Content,
  Scrollbar,
  Thumb,
  Corner: BaseScrollArea.Corner,
});
