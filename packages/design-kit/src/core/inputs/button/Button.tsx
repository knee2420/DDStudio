import { Button as BaseButton } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { mergeClassName } from '../../../shared/cn';
import './button.css';

export const buttonVariants = cva('dd-btn', {
  variants: {
    variant: {
      primary: 'dd-btn--primary',
      subtle: 'dd-btn--subtle',
      outline: 'dd-btn--outline',
      ghost: 'dd-btn--ghost',
      danger: 'dd-btn--danger',
    },
    size: {
      xs: 'dd-btn--xs',
      sm: 'dd-btn--sm',
      md: 'dd-btn--md',
      lg: 'dd-btn--lg',
      icon: 'dd-btn--icon',
      'icon-xs': 'dd-btn--icon-xs',
    },
  },
  defaultVariants: {
    variant: 'subtle',
    size: 'md',
  },
});

export type ButtonProps = BaseButton.Props & VariantProps<typeof buttonVariants>;

export function Button({ variant, size, className, ...props }: ButtonProps) {
  return <BaseButton className={mergeClassName(buttonVariants({ variant, size }), className)} {...props} />;
}
