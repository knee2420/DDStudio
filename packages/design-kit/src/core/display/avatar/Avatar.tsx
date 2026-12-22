import { Avatar as BaseAvatar } from '@base-ui/react/avatar';
import { cva, type VariantProps } from 'class-variance-authority';
import { mergeClassName } from '../../../shared/cn';
import './avatar.css';

export const avatarVariants = cva('dd-avatar', {
  variants: {
    size: {
      sm: 'dd-avatar--sm',
      md: 'dd-avatar--md',
      lg: 'dd-avatar--lg',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

export type AvatarRootProps = BaseAvatar.Root.Props & VariantProps<typeof avatarVariants>;

function Root({ size, className, ...props }: AvatarRootProps) {
  return <BaseAvatar.Root className={mergeClassName(avatarVariants({ size }), className)} {...props} />;
}

function Image({ className, ...props }: BaseAvatar.Image.Props) {
  return <BaseAvatar.Image className={mergeClassName('dd-avatar-image', className)} {...props} />;
}

function Fallback({ className, ...props }: BaseAvatar.Fallback.Props) {
  return <BaseAvatar.Fallback className={mergeClassName('dd-avatar-fallback', className)} {...props} />;
}

export const Avatar = Object.assign(Root, {
  Root,
  Image,
  Fallback,
});
