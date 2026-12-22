import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '../../../shared/cn';
import './card.css';

export const cardVariants = cva('dd-card', {
  variants: {
    variant: {
      outlined: 'dd-card--outlined',
      panel: 'dd-card--panel',
      floating: 'dd-card--floating',
    },
  },
  defaultVariants: {
    variant: 'outlined',
  },
});

export type CardProps = HTMLAttributes<HTMLDivElement> & VariantProps<typeof cardVariants>;

function CardRoot({ variant, className, ...props }: CardProps) {
  return <div className={cn(cardVariants({ variant }), className)} {...props} />;
}

function Header({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('dd-card-header', className)} {...props} />;
}

function Title({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('dd-card-title', className)} {...props} />;
}

function Description({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('dd-card-description', className)} {...props} />;
}

function Content({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('dd-card-content', className)} {...props} />;
}

function Footer({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('dd-card-footer', className)} {...props} />;
}

export const Card = Object.assign(CardRoot, {
  Root: CardRoot,
  Header,
  Title,
  Description,
  Content,
  Footer,
});
