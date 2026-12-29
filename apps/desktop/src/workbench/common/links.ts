import { defineCommand } from '../../platform/commands/common/commands';

/** 웹 주소를 컴퓨터의 브라우저로. 열기 전에 전체 주소를 보인다 */
export const OpenLink = defineCommand<{ url: string }>('view.openLink');

/** 앱 안의 탭에서 본다 */
export const ShowWebPage = defineCommand<{ url: string }>('web.show');
