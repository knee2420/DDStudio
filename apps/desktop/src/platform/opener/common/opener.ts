import { z } from 'zod';
import { defineRequest } from '../../ipc/common/ipc';

/** 컴퓨터의 브라우저로 연다. http, https, mailto만 */
export const OpenLinkExternally = defineRequest('workbench.shell.openLink', { url: z.string().min(1) });
