import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../../../shared/cn';
import './textarea.css';

export const textareaVariants = cva('dd-textarea', {
  variants: {
    variant: {
      outline: 'dd-textarea--outline',
      plain: 'dd-textarea--plain',
    },
    size: {
      sm: 'dd-textarea--sm',
      md: 'dd-textarea--md',
    },
  },
  defaultVariants: {
    variant: 'outline',
    size: 'md',
  },
});

export type TextareaProps = ComponentProps<'textarea'> & VariantProps<typeof textareaVariants>;

/** 여러 줄 입력. plain은 테두리가 있는 상자 안에 들어갈 때 쓴다 */
export function Textarea({ variant, size, className, ...props }: TextareaProps) {
  return <textarea className={cn(textareaVariants({ variant, size }), className)} {...props} />;
}
