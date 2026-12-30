import { DEVELOPMENT_PARAM } from '../common/environment';

/** 묶어서 나간 앱이 아닌지. 개발자만 볼 화면을 가릴 때 쓴다 */
export const isDevelopment = (): boolean => new URLSearchParams(window.location.search).has(DEVELOPMENT_PARAM);
