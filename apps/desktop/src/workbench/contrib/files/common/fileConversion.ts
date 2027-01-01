import { Uri } from 'contracts';
import { PARSED_FORMATS } from 'document-parsers/formats';
import { z } from 'zod';
import { extensionOf } from '../../../../base/common/path';
import { defineRequest } from '../../../../platform/ipc/common/ipc';

const CONVERTIBLE = new Set<string>(PARSED_FORMATS.filter(({ capabilities }) => (capabilities as readonly string[]).includes('convert')).flatMap(({ extensions }) => [...extensions]));
/** 문서(Markdown)로 바꿀 수 있는 파일 */
export const canConvert = (uri: Uri): boolean => CONVERTIBLE.has(extensionOf(uri));

/** 옆에 같은 이름의 문서를 만들고, 안의 그림은 첨부 파일을 두는 곳에 둔다. 원래 파일은 그대로다. folder의 표기는 `SaveAttachment`와 같다 */
export const ConvertFile = defineRequest('workbench.files.convert', { uri: Uri, folder: z.string().nullable().default(null) }, { uri: Uri, images: z.number() }, { feature: 'convert' });
