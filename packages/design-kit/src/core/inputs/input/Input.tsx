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
  };

export function Input({ size, htmlSize, className, ...props }: InputProps) {
  return <BaseInput size={htmlSize} className={mergeClassName(inputVariants({ size }), className)} {...props} />;
}
