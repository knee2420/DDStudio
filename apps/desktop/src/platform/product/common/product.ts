import json from '../../../../../../product.json';

/** 앱의 이름은 product.json에서만 정한다 */
export const product = {
  ...json,
  /** 앱 데이터 폴더의 이름 */
  dataFolderName: json.dataFolderName || json.nameShort,
  /** 다른 프로그램에 우리를 알리거나 파일에 적는 소문자 이름 */
  applicationName: json.applicationName || json.nameShort.toLowerCase(),
};
