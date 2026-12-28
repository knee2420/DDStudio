import { z } from 'zod';
import { defineRequest } from '../../ipc/common/ipc';

/** 패널, 탭, 최근 문서. 내용의 뜻은 화면만 안다 */
export const LayoutKind = z.enum(['panels', 'tabs', 'recent']);
export type LayoutKind = z.infer<typeof LayoutKind>;
export const LoadLayout = defineRequest('workbench.layout.load', { kind: LayoutKind }, { content: z.record(z.string(), z.unknown()).nullable() });
export const SaveLayout = defineRequest('workbench.layout.save', { kind: LayoutKind, content: z.record(z.string(), z.unknown()) });
