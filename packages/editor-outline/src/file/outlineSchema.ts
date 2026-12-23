import { z } from 'zod';
import type { OutlineNode, OutlineNodeType, ViewMode } from '../core';

/**
 * `.outline` 파일이 지켜야 하는 모양. 확인만 하고 값을 새로 만들지 않는다.
 * 모르는 칸은 문제 삼지 않는다. 열었다가 저장하는 것만으로 사용자의 파일에서 데이터가 사라지면 안 된다.
 */

const viewModeSchema: z.ZodType<ViewMode> = z.enum(['bullets', 'board']);

const nodeTypeSchema: z.ZodType<OutlineNodeType> = z.enum([
  'bullet', 'h1', 'h2', 'h3', 'todo', 'choice', 'code', 'quote', 'paragraph', 'divider',
]);

export const outlineNodeSchema: z.ZodType<OutlineNode> = z.lazy(() =>
  z.looseObject({
    id: z.string().min(1),
    text: z.string(),
    children: z.array(outlineNodeSchema),
    isFolded: z.boolean().optional(),
    nodeType: nodeTypeSchema.optional(),
    isCompleted: z.boolean().optional(),
    completedAt: z.number().optional(),
    note: z.string().optional(),
    file: z.looseObject({ target: z.string().min(1), options: z.record(z.string(), z.unknown()).optional() }).optional(),
    viewMode: viewModeSchema.optional(),
    createdAt: z.number().optional(),
    updatedAt: z.number().optional(),
  })
);

export const outlineDocumentSchema = z.looseObject({
  id: z.string().min(1),
  title: z.string(),
  rootNodes: z.array(outlineNodeSchema),
  defaultView: viewModeSchema.optional(),
  createdAt: z.number().optional(),
  updatedAt: z.number().optional(),
});
