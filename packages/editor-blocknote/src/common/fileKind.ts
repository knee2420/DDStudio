const IMAGE = /\.(?:png|jpe?g|gif|svg|webp|avif|bmp|ico)$/i;

/** 이름만 보고 그림인지 */
export const isImageFile = (name: string): boolean => IMAGE.test(name);
