import { Input as BaseInput } from '@base-ui/react/input';
import { cva, type VariantProps } from 'class-variance-authority';
import { mergeClassName } from '../../../shared/cn';
import './input.css';

export const inputVariants = cva('dd-input', {
  variants: {
    size: {
      sm: 'dd-input--sm',
      md: 'dd-input--md',
      lg: 'dd-input--lg',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

export type InputProps = Omit<BaseInput.Props, 'size'> &
  VariantProps<typeof inputVariants> & {
    htmlSize?: number;
    /** plain은 테두리 없이 글이 있던 자리에서 바로 고치는 칸 */
    variant?: 'outline' | 'plain';
  };

export function Input({ size, variant = 'outline', htmlSize, className, ...props }: InputProps) {
  return <BaseInput size={htmlSize} className={mergeClassName(variant === 'plain' ? 'dd-input-plain' : inputVariants({ size }), className)} {...props} />;
}
