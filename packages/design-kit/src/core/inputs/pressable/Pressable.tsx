import { Button as BaseButton } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { mergeClassName } from '../../../shared/cn';
import './pressable.css';

export const pressableVariants = cva('dd-pressable', {
  variants: {
    variant: {
      plain: '',
      row: 'dd-pressable--row',
      text: 'dd-pressable--text',
    },
  },
  defaultVariants: {
    variant: 'plain',
  },
});

export type PressableProps = BaseButton.Props & VariantProps<typeof pressableVariants>;

/** 단추처럼 생기지 않은 누르는 것. 목록의 한 줄, 글 속의 링크, 카드 통째 */
export function Pressable({ variant, className, ...props }: PressableProps) {
  return <BaseButton className={mergeClassName(pressableVariants({ variant }), className)} {...props} />;
}
