import { z } from 'zod';
import { Anchor } from './anchor';

export const Marker = z.object({
  id: z.string().min(1),
  kind: z.enum(['evidence', 'search', 'change', 'warning', 'highlight']),
  anchor: Anchor,
  label: z.string().optional(),
});
export type Marker = z.infer<typeof Marker>;

const annotationBase = {
  id: z.string().min(1),
  author: z.enum(['user', 'agent']),
  createdAt: z.int().nonnegative(),
};

export const Annotation = z.discriminatedUnion('kind', [
  z.object({ ...annotationBase, kind: z.literal('attention'), anchor: Anchor }),
  z.object({ ...annotationBase, kind: z.literal('comment'), anchor: Anchor, body: z.string().min(1) }),
  z.object({ ...annotationBase, kind: z.literal('reply'), parentId: z.string().min(1), body: z.string().min(1) }),
  z.object({ ...annotationBase, kind: z.literal('suggestion'), anchor: Anchor, replacement: z.string() }),
  z.object({ ...annotationBase, kind: z.literal('tag'), anchor: Anchor, name: z.string().min(1) }),
]);
export type Annotation = z.infer<typeof Annotation>;
