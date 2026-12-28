import json from '../../../../../../product.json';

/** 앱의 이름은 product.json에서만 정한다 */
export const product = {
  ...json,
  /** 앱 데이터 폴더의 이름 */
  dataFolderName: json.dataFolderName || json.nameShort,
};
