/** 웹 주소만 연다. `javascript:` 같은 주소를 막는다 */
export const isWebUrl = (url: string): boolean => /^https?:\/\//i.test(url);
